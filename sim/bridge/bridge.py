"""Exposes one car's Autoware AD API over HTTP and WebSocket.

The AD API is only reachable over DDS inside the car's network namespace,
so this runs next to the stack and gives the web back end plain JSON.
"""

import asyncio
import json
import logging
import math
import os
import threading

import rclpy
import tornado.ioloop
import tornado.web
import tornado.websocket
from autoware_adapi_v1_msgs.msg import (
    LocalizationInitializationState,
    MotionState,
    OperationModeState,
    Route,
    RouteState,
    VehicleKinematics,
)
from autoware_adapi_v1_msgs.srv import (
    ChangeOperationMode,
    ClearRoute,
    InitializeLocalization,
    SetRoutePoints,
)
from geometry_msgs.msg import Pose, PoseWithCovarianceStamped
from rclpy.node import Node
from rclpy.qos import DurabilityPolicy, QoSProfile, ReliabilityPolicy

PORT = int(os.environ.get("BRIDGE_PORT", "8765"))
PUBLISH_HZ = float(os.environ.get("BRIDGE_PUBLISH_HZ", "10"))
SERVICE_TIMEOUT_S = float(os.environ.get("BRIDGE_SERVICE_TIMEOUT_S", "10"))

LOCALIZATION = {
    LocalizationInitializationState.UNINITIALIZED: "uninitialized",
    LocalizationInitializationState.INITIALIZING: "initializing",
    LocalizationInitializationState.INITIALIZED: "initialized",
}
ROUTING = {
    RouteState.UNSET: "unset",
    RouteState.SET: "set",
    RouteState.ARRIVED: "arrived",
    RouteState.CHANGING: "changing",
}
OPERATION_MODE = {
    OperationModeState.STOP: "stop",
    OperationModeState.AUTONOMOUS: "autonomous",
    OperationModeState.LOCAL: "local",
    OperationModeState.REMOTE: "remote",
}
MOTION = {
    MotionState.STOPPED: "stopped",
    MotionState.STARTING: "starting",
    MotionState.MOVING: "moving",
}

LATCHED = QoSProfile(
    depth=1,
    reliability=ReliabilityPolicy.RELIABLE,
    durability=DurabilityPolicy.TRANSIENT_LOCAL,
)
LATEST = QoSProfile(depth=1, reliability=ReliabilityPolicy.BEST_EFFORT)


def yaw_of(orientation):
    return math.atan2(
        2 * (orientation.w * orientation.z + orientation.x * orientation.y),
        1 - 2 * (orientation.y**2 + orientation.z**2),
    )


def pose_of(body):
    pose = Pose()
    pose.position.x = float(body["x"])
    pose.position.y = float(body["y"])
    pose.position.z = float(body["z"])
    pose.orientation.z = math.sin(float(body["yaw"]) / 2)
    pose.orientation.w = math.cos(float(body["yaw"]) / 2)
    return pose


class Car(Node):
    def __init__(self):
        super().__init__("steady_taxi_bridge")
        self.state = {
            "pose": None,
            "speed": None,
            "localization": "unknown",
            "routing": "unknown",
            "operationMode": "unknown",
            "autonomousAvailable": False,
            "motion": "unknown",
            "routeLanelets": [],
        }
        self.initialize = self.create_client(InitializeLocalization, "/api/localization/initialize")
        self.set_route = self.create_client(SetRoutePoints, "/api/routing/set_route_points")
        self.change_route = self.create_client(SetRoutePoints, "/api/routing/change_route_points")
        self.clear_route = self.create_client(ClearRoute, "/api/routing/clear_route")
        self.engage = self.create_client(ChangeOperationMode, "/api/operation_mode/change_to_autonomous")
        self.stop = self.create_client(ChangeOperationMode, "/api/operation_mode/change_to_stop")

        self.create_subscription(VehicleKinematics, "/api/vehicle/kinematics", self.on_kinematics, LATEST)
        self.create_subscription(
            LocalizationInitializationState,
            "/api/localization/initialization_state",
            lambda m: self.state.update(localization=LOCALIZATION.get(m.state, "unknown")),
            LATCHED,
        )
        self.create_subscription(
            RouteState,
            "/api/routing/state",
            lambda m: self.state.update(routing=ROUTING.get(m.state, "unknown")),
            LATCHED,
        )
        self.create_subscription(Route, "/api/routing/route", self.on_route, LATCHED)
        self.create_subscription(OperationModeState, "/api/operation_mode/state", self.on_operation_mode, LATCHED)
        self.create_subscription(
            MotionState,
            "/api/motion/state",
            lambda m: self.state.update(motion=MOTION.get(m.state, "unknown")),
            LATCHED,
        )

    def on_kinematics(self, msg):
        pose = msg.pose.pose.pose
        self.state["pose"] = {
            "x": pose.position.x,
            "y": pose.position.y,
            "z": pose.position.z,
            "yaw": yaw_of(pose.orientation),
        }
        self.state["speed"] = msg.twist.twist.twist.linear.x

    def on_route(self, msg):
        segments = msg.data[0].segments if msg.data else []
        self.state["routeLanelets"] = [segment.preferred.id for segment in segments]

    def on_operation_mode(self, msg):
        self.state["operationMode"] = OPERATION_MODE.get(msg.mode, "unknown")
        self.state["autonomousAvailable"] = msg.is_autonomous_mode_available

    def ready(self):
        return self.state["localization"] != "unknown" and all(
            client.service_is_ready() for client in (self.initialize, self.set_route, self.engage)
        )

    async def call(self, client, request):
        loop = asyncio.get_running_loop()
        done = loop.create_future()
        client.call_async(request).add_done_callback(
            lambda ros_future: loop.call_soon_threadsafe(done.set_result, ros_future.result())
        )
        status = (await asyncio.wait_for(done, SERVICE_TIMEOUT_S)).status
        return {"success": status.success, "code": status.code, "message": status.message}


def stamp(header, car):
    header.frame_id = "map"
    header.stamp = car.get_clock().now().to_msg()


def initialize_request(car, body):
    stamped = PoseWithCovarianceStamped()
    stamp(stamped.header, car)
    stamped.pose.pose = pose_of(body)
    return InitializeLocalization.Request(pose=[stamped])


def route_request(car, body):
    request = SetRoutePoints.Request(
        goal=pose_of(body),
        waypoints=[pose_of(waypoint) for waypoint in body.get("waypoints", [])],
    )
    stamp(request.header, car)
    return request


class Health(tornado.web.RequestHandler):
    def initialize(self, car):
        self.car = car

    def get(self):
        ready = self.car.ready()
        self.set_status(200 if ready else 503)
        self.finish({"ready": ready})


class ServiceCall(tornado.web.RequestHandler):
    def initialize(self, car, client, build):
        self.car = car
        self.client = client
        self.build = build

    async def post(self):
        request = self.build(self.car, json.loads(self.request.body or b"{}"))
        self.finish(await self.car.call(self.client, request))

    def write_error(self, status_code, **kwargs):
        error = kwargs["exc_info"][1] if "exc_info" in kwargs else None
        self.finish({"success": False, "code": status_code, "message": repr(error) if error else self._reason})


class StateStream(tornado.websocket.WebSocketHandler):
    def initialize(self, car):
        self.car = car

    def check_origin(self, origin):
        return True

    def open(self):
        self.timer = tornado.ioloop.PeriodicCallback(self.publish, 1000 / PUBLISH_HZ)
        self.timer.start()

    def publish(self):
        self.write_message(json.dumps(self.car.state))

    def on_close(self):
        self.timer.stop()


async def serve(car):
    def call(client, build):
        return ServiceCall, {"car": car, "client": client, "build": build}

    tornado.web.Application(
        [
            (r"/health", Health, {"car": car}),
            (r"/state", StateStream, {"car": car}),
            (r"/initialize", *call(car.initialize, initialize_request)),
            (r"/route", *call(car.set_route, route_request)),
            (r"/route/change", *call(car.change_route, route_request)),
            (r"/route/clear", *call(car.clear_route, lambda *_: ClearRoute.Request())),
            (r"/engage", *call(car.engage, lambda *_: ChangeOperationMode.Request())),
            (r"/stop", *call(car.stop, lambda *_: ChangeOperationMode.Request())),
        ]
    ).listen(PORT)
    logging.info("bridge listening on %d", PORT)
    await asyncio.Event().wait()


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    rclpy.init()
    car = Car()
    threading.Thread(target=rclpy.spin, args=(car,), daemon=True).start()
    asyncio.run(serve(car))


if __name__ == "__main__":
    main()
