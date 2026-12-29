"""Publishes /clock, starting at the real time and running CLOCK_SCALE times as fast."""

import os
import time

import rclpy
from rclpy.node import Node
from rclpy.qos import QoSProfile, ReliabilityPolicy
from rosgraph_msgs.msg import Clock

PERIOD_S = 0.002


def main():
    scale = float(os.environ["CLOCK_SCALE"])
    rclpy.init()
    node = Node("game_clock")
    publisher = node.create_publisher(
        Clock, "/clock", QoSProfile(depth=1, reliability=ReliabilityPolicy.BEST_EFFORT)
    )
    started_at, started = time.time(), time.monotonic()
    message = Clock()
    while rclpy.ok():
        now = started_at + (time.monotonic() - started) * scale
        message.clock.sec = int(now)
        message.clock.nanosec = int(now % 1 * 1e9)
        publisher.publish(message)
        time.sleep(PERIOD_S)


if __name__ == "__main__":
    main()
