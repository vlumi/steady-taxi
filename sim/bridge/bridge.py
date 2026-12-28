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
    DoorCommand,
    DoorStatus,
    DoorStatusArray,
    HazardLights,
    LocalizationInitializationState,
    MotionState,
    OperationModeState,
    Route,
    RouteState,
    TurnIndicators,
    VehicleKinematics,
    VehicleStatus,
    VelocityFactor,
    VelocityFactorArray,
)
from autoware_adapi_v1_msgs.srv import (
    ChangeOperationMode,
    ClearRoute,
    InitializeLocalization,
    SetDoorCommand,
    SetRoutePoints,
)
from autoware_internal_msgs.msg import MissionRemainingDistanceTime
from autoware_perception_msgs.msg import (
    ObjectClassification,
    Shape,
    TrafficLightElement,
    TrafficLightGroup,
    TrafficLightGroupArray,
)
from autoware_planning_msgs.msg import Trajectory
from autoware_simulation_msgs.msg import SimulatedObject
from geometry_msgs.msg import Pose, PoseWithCovarianceStamped
from rclpy.node import Node
from rclpy.qos import DurabilityPolicy, QoSProfile, ReliabilityPolicy

PORT = int(os.environ.get("BRIDGE_PORT", "8765"))
PUBLISH_HZ = float(os.environ.get("BRIDGE_PUBLISH_HZ", "10"))
SERVICE_TIMEOUT_S = float(os.environ.get("BRIDGE_SERVICE_TIMEOUT_S", "10"))
PATH_SPACING_M = float(os.environ.get("BRIDGE_PATH_SPACING_M", "2"))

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
OBJECT_KINDS = {
    "car": (ObjectClassification.CAR, Shape.BOUNDING_BOX),
    "pedestrian": (ObjectClassification.PEDESTRIAN, Shape.CYLINDER),
}
OBJECT_SPEED_LIMIT = 30.0
SIGNAL_COLORS = {
    "red": TrafficLightElement.RED,
    "amber": TrafficLightElement.AMBER,
    "green": TrafficLightElement.GREEN,
}

DOORS = {
    DoorStatus.OPENED: "open",
    DoorStatus.CLOSED: "closed",
    DoorStatus.OPENING: "opening",
    DoorStatus.CLOSING: "closing",
}
INDICATORS = {TurnIndicators.LEFT: "left", TurnIndicators.RIGHT: "right"}
FACTOR_STATUS = {VelocityFactor.APPROACHING: "approaching", VelocityFactor.STOPPED: "stopped"}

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
            "acceleration": None,
            "indicators": "none",
            "hazardLights": False,
            "path": [],
            "slowingFor": [],
            "remaining": None,
            "doors": [],
        }
        self.initialize = self.create_client(InitializeLocalization, "/api/localization/initialize")
        self.set_route = self.create_client(SetRoutePoints, "/api/routing/set_route_points")
        self.change_route = self.create_client(SetRoutePoints, "/api/routing/change_route_points")
        self.clear_route = self.create_client(ClearRoute, "/api/routing/clear_route")
        self.engage = self.create_client(ChangeOperationMode, "/api/operation_mode/change_to_autonomous")
        self.stop = self.create_client(ChangeOperationMode, "/api/operation_mode/change_to_stop")
        self.doors = self.create_client(SetDoorCommand, "/api/vehicle/doors/command")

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

        self.create_subscription(VehicleStatus, "/api/vehicle/status", self.on_status, LATEST)
        self.create_subscription(Trajectory, "/planning/trajectory", self.on_trajectory, LATEST)
        self.create_subscription(
            DoorStatusArray,
            "/api/vehicle/doors/status",
            lambda m: self.state.update(doors=[DOORS.get(door.status, "unknown") for door in m.doors]),
            LATCHED,
        )
        self.create_subscription(
            VelocityFactorArray, "/api/planning/velocity_factors", self.on_velocity_factors, LATEST
        )
        self.create_subscription(
            MissionRemainingDistanceTime,
            "/planning/mission_remaining_distance_time",
            lambda m: self.state.update(
                remaining={"distance": m.remaining_distance, "time": m.remaining_time}
            ),
            LATEST,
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
        self.state["acceleration"] = msg.accel.accel.accel.linear.x

    def on_status(self, msg):
        self.state["indicators"] = INDICATORS.get(msg.turn_indicators.status, "none")
        self.state["hazardLights"] = msg.hazard_lights.status == HazardLights.ENABLE

    def on_trajectory(self, msg):
        """Keeps the part of the planned trajectory ahead of the car, thinned out."""
        points = msg.points
        pose = self.state["pose"]
        if pose and points:
            here = (pose["x"], pose["y"])
            nearest = min(
                range(len(points)),
                key=lambda i: math.dist(here, (points[i].pose.position.x, points[i].pose.position.y)),
            )
            points = points[nearest:]

        path = []
        for point in points:
            position = point.pose.position
            if not path or math.dist(path[-1], (position.x, position.y)) >= PATH_SPACING_M:
                path.append((round(position.x, 2), round(position.y, 2)))
        self.state["path"] = path

    def on_velocity_factors(self, msg):
        self.state["slowingFor"] = [
            {
                "behavior": factor.behavior,
                "status": FACTOR_STATUS.get(factor.status, "unknown"),
                "distance": factor.distance,
                "x": factor.pose.position.x,
                "y": factor.pose.position.y,
            }
            for factor in msg.factors
        ]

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


class WorldObjects:
    """Keeps the simulator's dummy perception objects equal to the list last given."""

    def __init__(self, node):
        self.node = node
        self.publisher = node.create_publisher(
            SimulatedObject, "/simulation/dummy_perception_publisher/object_info", 100
        )
        self.known = None

    def sync(self, objects):
        if self.known is None:
            self.publish(SimulatedObject(action=SimulatedObject.DELETE_ALL))
            self.known = {}
        wanted = {int(spec["id"]): spec for spec in objects}
        for gone in self.known.keys() - wanted.keys():
            self.publish(SimulatedObject(action=SimulatedObject.DELETE), gone)
        for key, spec in wanted.items():
            if self.known.get(key) != spec:
                action = SimulatedObject.MODIFY if key in self.known else SimulatedObject.ADD
                self.publish(self.describe(spec, action), key)
        self.known = wanted

    def publish(self, message, key=0):
        message.header.frame_id = "map"
        message.header.stamp = self.node.get_clock().now().to_msg()
        message.id.uuid = list(key.to_bytes(16, "big"))
        self.publisher.publish(message)

    @staticmethod
    def describe(spec, action):
        label, shape = OBJECT_KINDS[spec["kind"]]
        message = SimulatedObject(action=action)
        message.initial_state.pose_covariance.pose = pose_of(spec)
        message.initial_state.twist_covariance.twist.linear.x = float(spec["speed"])
        message.classification.label = label
        message.classification.probability = 1.0
        message.shape.type = shape
        message.shape.dimensions.x = float(spec["length"])
        message.shape.dimensions.y = float(spec["width"])
        message.shape.dimensions.z = float(spec["height"])
        message.max_velocity = OBJECT_SPEED_LIMIT
        message.min_velocity = -OBJECT_SPEED_LIMIT
        return message


class Signals:
    """Passes traffic light states to the simulator, which relays them as if perceived."""

    def __init__(self, node):
        self.node = node
        self.publisher = node.create_publisher(
            TrafficLightGroupArray, "/simulator/input/traffic_signals", 1
        )

    def show(self, signals):
        if not signals:
            return
        message = TrafficLightGroupArray(stamp=self.node.get_clock().now().to_msg())
        for signal in signals:
            lamp = TrafficLightElement(
                color=SIGNAL_COLORS[signal["color"]],
                shape=TrafficLightElement.CIRCLE,
                status=TrafficLightElement.SOLID_ON,
                confidence=1.0,
            )
            message.traffic_light_groups.append(
                TrafficLightGroup(traffic_light_group_id=int(signal["id"]), elements=[lamp])
            )
        self.publisher.publish(message)


def stamp(header, car):
    header.frame_id = "map"
    header.stamp = car.get_clock().now().to_msg()


def initialize_request(car, body):
    stamped = PoseWithCovarianceStamped()
    stamp(stamped.header, car)
    stamped.pose.pose = pose_of(body)
    return InitializeLocalization.Request(pose=[stamped])


def doors_request(car, body):
    command = DoorCommand.OPEN if body["open"] else DoorCommand.CLOSE
    return SetDoorCommand.Request(
        doors=[DoorCommand(index=index, command=command) for index in range(len(car.state["doors"]))]
    )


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


class Put(tornado.web.RequestHandler):
    """Hands a JSON body to a function."""

    def initialize(self, accept):
        self.accept = accept

    def put(self):
        self.accept(json.loads(self.request.body))
        self.finish({"success": True, "code": 0, "message": ""})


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
            (r"/objects", Put, {"accept": WorldObjects(car).sync}),
            (r"/signals", Put, {"accept": Signals(car).show}),
            (r"/initialize", *call(car.initialize, initialize_request)),
            (r"/route", *call(car.set_route, route_request)),
            (r"/route/change", *call(car.change_route, route_request)),
            (r"/route/clear", *call(car.clear_route, lambda *_: ClearRoute.Request())),
            (r"/engage", *call(car.engage, lambda *_: ChangeOperationMode.Request())),
            (r"/stop", *call(car.stop, lambda *_: ChangeOperationMode.Request())),
            (r"/doors", *call(car.doors, doors_request)),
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
