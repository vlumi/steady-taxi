"""Applies tuning.yaml to Autoware's planning parameter files, in place."""

import sys
from pathlib import Path

import yaml
from ament_index_python.packages import get_package_share_directory


def main(tuning_path):
    config = Path(get_package_share_directory("autoware_planning_config")) / "config"
    for relative, changes in yaml.safe_load(Path(tuning_path).read_text()).items():
        path = config / relative
        document = yaml.safe_load(path.read_text())
        parameters = document["/**"]["ros__parameters"]
        for dotted, value in changes.items():
            *groups, name = dotted.split(".")
            target = parameters
            for group in groups:
                target = target[group]
            if name not in target:
                raise KeyError(f"{relative} has no parameter {dotted}")
            print(f"{relative}: {dotted} {target[name]} -> {value}")
            target[name] = value
        path.write_text(yaml.safe_dump(document))


if __name__ == "__main__":
    main(sys.argv[1])
