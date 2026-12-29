import type { CarState } from "@steady-taxi/protocol";
import { expect, test } from "vitest";
import { parked } from "../car/carStates.ts";
import { distance } from "../map/geometry.ts";
import type { RoadLanelet } from "../map/lanelet2.ts";
import { DEFAULT_RULES, everyLevel, Shift, type ShiftRules } from "./shift.ts";

const lane = (id: number, y: number): RoadLanelet => ({
  id,
  left: [],
  right: [],
  centerline: [
    { x: 0, y, z: 0 },
    { x: 100, y, z: 0 },
  ],
  speedLimit: 10,
  turn: "straight",
  junction: false,
});

// With random() fixed at 0, every spot is a quarter of the way along the first lane.
const lanes = [lane(1, 0), lane(2, 500)];
const SPOT = { x: 25, y: 0 };

const rules: ShiftRules = {
  ...DEFAULT_RULES,
  minutes: 60,
  zoneRadius: 10,
  patience: 100,
  approachSpeed: Infinity,
  queueing: 0,
  boarding: 2,
  maxWaiting: 2,
  spawnEvery: [30, 30],
  minRideDistance: 0,
  baseFare: 5,
  farePerMetre: 0,
  callOutPerMetre: 0,
  topTip: 0.5,
  hurriedShare: 0,
  kerbShare: 0,
};

const standingAt = (x: number, y: number): CarState => ({
  ...parked,
  pose: { x, y, z: 0, yaw: 0 },
});
const drivingAt = (x: number, y: number): CarState => ({ ...standingAt(x, y), speed: 5 });
const elsewhere = drivingAt(900, 900);

function startedShift() {
  const shift = new Shift(lanes, distance, everyLevel(rules), () => 0);
  shift.start(0);
  shift.tick(1, elsewhere, 0);
  return shift;
}

/** Ticks once a second, as the stream of taxi states would. */
function stand(shift: Shift, car: CarState, from: number, seconds: number, taxi = 1) {
  for (let s = 0; s <= seconds; s++) shift.tick(taxi, car, from + s * 1000);
}

test("nothing happens before the shift starts", () => {
  const shift = new Shift(lanes, distance, everyLevel(rules), () => 0);

  shift.tick(1, elsewhere, 0);

  expect(shift.snapshot).toMatchObject({ running: false, rides: [] });
});

test("a request appears at once, then at the spawn interval up to the limit", () => {
  const shift = startedShift();
  expect(shift.snapshot.rides).toHaveLength(1);

  shift.tick(1, elsewhere, 29_000);
  expect(shift.snapshot.rides).toHaveLength(1);
  shift.tick(1, elsewhere, 30_000);
  expect(shift.snapshot.rides).toHaveLength(2);
  shift.tick(1, elsewhere, 60_000);
  expect(shift.snapshot.rides).toHaveLength(2);
});

test("a request carries its zones, its deadline and its fare", () => {
  const [ride] = startedShift().snapshot.rides;

  expect(ride).toEqual({
    id: 1,
    pickup: SPOT,
    dropoff: SPOT,
    status: "waiting",
    taxi: null,
    requestedAt: 0,
    expiresAt: 100_000,
    fare: 5,
    hurried: false,
    dropoffHeading: null,
  });
});

test("a passenger waits longer and pays more the further the nearest taxi has to come", () => {
  const shift = new Shift(
    lanes,
    distance,
    everyLevel({ ...rules, approachSpeed: 5, callOutPerMetre: 0.01 }),
    () => 0,
  );
  shift.start(0);
  shift.tick(1, standingAt(825, 0), 0);
  shift.tick(2, standingAt(425, 0), 0);
  shift.tick(1, standingAt(825, 0), 30_000);

  const [first, second] = shift.snapshot.rides;

  expect(first).toMatchObject({ expiresAt: 100_000 + 160_000, fare: 5 + 8 });
  expect(second).toMatchObject({ expiresAt: 30_000 + 100_000 + 80_000, fare: 5 + 4 });
});

test("a taxi with a passenger aboard is reckoned to set them down first", () => {
  const draws = [0, 0, 0.5, 0, 0];
  let next = 0;
  const shift = new Shift(
    lanes,
    distance,
    everyLevel({ ...rules, approachSpeed: 5, minRideDistance: 400 }),
    () => draws[next++ % draws.length]!,
  );
  shift.start(0);
  stand(shift, standingAt(25, 0), 0, 2);

  shift.tick(1, standingAt(25, 0), 30_000);

  expect(shift.snapshot.rides[1]).toMatchObject({ expiresAt: 30_000 + 100_000 + 200_000 });
});

test("a taxi with no way to the pickup is reckoned to come in a straight line", () => {
  const shift = new Shift(
    lanes,
    () => Infinity,
    everyLevel({ ...rules, approachSpeed: 5 }),
    () => 0,
  );
  shift.start(0);

  shift.tick(1, standingAt(425, 0), 0);

  expect(shift.snapshot.rides[0]).toMatchObject({ expiresAt: 100_000 + 80_000 });
});

test("passengers already waiting make the next one more patient", () => {
  const shift = new Shift(lanes, distance, everyLevel({ ...rules, queueing: 40 }), () => 0);
  shift.start(0);
  shift.tick(1, elsewhere, 0);
  shift.tick(2, elsewhere, 0);

  shift.tick(1, elsewhere, 30_000);

  expect(shift.snapshot.rides[1]).toMatchObject({ expiresAt: 30_000 + 100_000 + 20_000 });
});

test("standing in the pickup zone for the boarding time takes the passenger aboard", () => {
  const shift = startedShift();

  shift.tick(1, standingAt(30, 4), 10_000);
  shift.tick(1, standingAt(30, 4), 11_000);
  expect(shift.snapshot.rides[0]?.status).toBe("waiting");
  shift.tick(1, standingAt(30, 4), 12_000);

  expect(shift.snapshot.rides[0]?.status).toBe("riding");
  expect(shift.snapshot.lastEvent).toEqual({ at: 12_000, text: "Passenger aboard" });
});

test("driving through a zone picks nobody up", () => {
  const shift = startedShift();

  stand(shift, drivingAt(25, 0), 10_000, 5);

  expect(shift.snapshot.rides[0]?.status).toBe("waiting");
});

test("standing outside the zone picks nobody up", () => {
  const shift = startedShift();

  stand(shift, standingAt(25, 11), 10_000, 5);

  expect(shift.snapshot.rides[0]?.status).toBe("waiting");
});

test("a taxi with only its nose in the zone is served", () => {
  const shift = startedShift();

  stand(shift, standingAt(12, 0), 10_000, 2);

  expect(shift.snapshot.rides[0]?.status).toBe("riding");
});

test("setting down in the drop-off zone pays the fare and a tip for a prompt pickup", () => {
  const shift = startedShift();
  stand(shift, standingAt(25, 0), 48_000, 2);

  shift.tick(1, drivingAt(60, 0), 55_000);
  stand(shift, standingAt(25, 0), 60_000, 2);

  // Picked up with half the patience left: half of the 50% top tip on a fare of 5.
  expect(shift.snapshot).toMatchObject({ earnings: 6.25, delivered: 1, missed: 0 });
  expect(shift.snapshot.rides.every((ride) => ride.status === "waiting")).toBe(true);
  expect(shift.snapshot.lastEvent?.text).toBe("Delivered: +6.25");
});

test("the taxi carries one passenger at a time", () => {
  const shift = startedShift();
  shift.tick(1, elsewhere, 30_000);
  stand(shift, standingAt(25, 0), 40_000, 2);

  stand(shift, standingAt(900, 900), 50_000, 5);

  expect(shift.snapshot.rides.map((ride) => ride.status)).toEqual(["riding", "waiting"]);
});

test("a full taxi stopping at another pickup is told why nobody boards", () => {
  const far = [lane(1, 0), lane(2, 500)];
  // Each request draws a pickup on lane 1, a drop-off on lane 2 and its spawn interval.
  const draws = [0, 0, 0.5, 0, 0];
  let next = 0;
  const random = () => draws[next++ % draws.length]!;
  const shift = new Shift(far, distance, everyLevel({ ...rules, minRideDistance: 400 }), random);
  shift.start(0);
  shift.tick(1, elsewhere, 0);
  shift.tick(1, elsewhere, 30_000);
  stand(shift, standingAt(25, 0), 40_000, 2);
  shift.tick(1, drivingAt(60, 0), 45_000);

  stand(shift, standingAt(25, 0), 50_000, 5);

  expect(shift.snapshot.rides.map((ride) => ride.status)).toEqual(["riding", "waiting"]);
  expect(shift.snapshot.lastEvent).toEqual({ at: 50_000, text: "Taxi 1 already has a passenger" });
});

test("a passenger left waiting gives up", () => {
  const shift = startedShift();

  shift.tick(1, elsewhere, 100_000);

  expect(shift.snapshot.rides.some((ride) => ride.id === 1)).toBe(false);
  expect(shift.snapshot.missed).toBe(1);
});

test("a passenger aboard never gives up", () => {
  const shift = startedShift();
  stand(shift, standingAt(25, 0), 10_000, 2);

  shift.tick(1, drivingAt(60, 0), 500_000);

  expect(shift.snapshot.rides.find((ride) => ride.id === 1)?.status).toBe("riding");
});

test("ending the shift clears the requests and keeps the tally", () => {
  const shift = startedShift();
  stand(shift, standingAt(25, 0), 48_000, 2);
  shift.tick(1, drivingAt(60, 0), 55_000);
  stand(shift, standingAt(25, 0), 60_000, 2);

  shift.end(70_000);

  expect(shift.snapshot).toMatchObject({ running: false, rides: [], delivered: 1 });
  expect(shift.snapshot.lastEvent?.text).toBe("Shift over: 1 delivered, score 6.25");
});

test("the doors are wanted open from stopping in a zone until a moment after boarding", () => {
  const shift = startedShift();

  shift.tick(1, standingAt(25, 0), 10_000);
  expect(shift.snapshot.boarding).toEqual([1]);
  stand(shift, standingAt(25, 0), 11_000, 1);
  expect(shift.snapshot.rides[0]?.status).toBe("riding");
  expect(shift.snapshot.boarding).toEqual([1]);

  shift.tick(1, drivingAt(30, 0), 14_000);
  expect(shift.snapshot.boarding).toEqual([]);
});

test("the doors are not wanted open where there is nobody to serve", () => {
  const shift = startedShift();

  stand(shift, standingAt(25, 11), 10_000, 5);

  expect(shift.snapshot.boarding).toEqual([]);
});

test("two taxis each carry their own passenger", () => {
  const shift = startedShift();
  shift.tick(1, elsewhere, 30_000);

  stand(shift, standingAt(25, 0), 40_000, 2, 1);
  stand(shift, standingAt(25, 0), 50_000, 2, 2);

  expect(shift.snapshot.rides.map((ride) => ride.taxi)).toEqual([1, 2]);
});

test("a taxi sets down only its own passenger", () => {
  const shift = startedShift();
  stand(shift, standingAt(25, 0), 10_000, 2, 1);
  shift.tick(1, drivingAt(900, 900), 13_000);

  stand(shift, standingAt(25, 0), 20_000, 5, 2);

  expect(shift.snapshot.delivered).toBe(0);
  expect(shift.snapshot.rides.find((ride) => ride.id === 1)?.taxi).toBe(1);
});

test("the score is the earnings less a penalty for every passenger missed", () => {
  const shift = new Shift(lanes, distance, everyLevel({ ...rules, missedPenalty: 3 }), () => 0);
  shift.start(0);
  shift.tick(1, elsewhere, 0);
  stand(shift, standingAt(25, 0), 10_000, 2);
  stand(shift, standingAt(25, 0), 20_000, 2);
  expect(shift.snapshot).toMatchObject({ delivered: 1, score: shift.snapshot.earnings });

  shift.tick(1, elsewhere, 30_000);
  shift.tick(1, elsewhere, 140_000);

  expect(shift.snapshot.missed).toBe(1);
  expect(shift.snapshot.score).toBeCloseTo(shift.snapshot.earnings - 3);
});

test("a shift ends by itself when its time is up, and remembers the level's best score", () => {
  const shift = new Shift(lanes, distance, everyLevel({ ...rules, minutes: 1 }), () => 0);
  shift.start(0, "quiet");
  expect(shift.snapshot).toMatchObject({ level: "quiet", endsAt: 60_000, best: null });
  shift.tick(1, elsewhere, 0);
  stand(shift, standingAt(25, 0), 10_000, 2);
  stand(shift, standingAt(25, 0), 20_000, 2);
  const { score } = shift.snapshot;

  shift.tick(1, elsewhere, 60_000);

  expect(shift.snapshot).toMatchObject({ running: false, endsAt: null, best: score });
  expect(shift.snapshot.lastEvent?.text).toBe(`Shift over: 1 delivered, score ${score.toFixed(2)}`);

  shift.start(70_000, "quiet");
  expect(shift.snapshot.best).toBe(score);
  shift.start(70_000, "rush");
  expect(shift.snapshot.best).toBeNull();
});

test("each level plays by its own rules", () => {
  const levels = { ...everyLevel(rules), rush: { ...rules, patience: 20 } };
  const shift = new Shift(lanes, distance, levels, () => 0);

  shift.start(0, "rush");
  shift.tick(1, elsewhere, 0);

  expect(shift.snapshot.rides[0]?.expiresAt).toBe(20_000);
});

test("a passenger in a hurry gives up sooner and pays more", () => {
  const hurry = { ...rules, hurriedShare: 1, hurriedPatience: 0.6, hurriedFare: 1.5 };
  const shift = new Shift(lanes, distance, everyLevel(hurry), () => 0);
  shift.start(0);

  shift.tick(1, elsewhere, 0);

  expect(shift.snapshot.rides[0]).toMatchObject({ hurried: true, expiresAt: 60_000, fare: 7.5 });
});

test("a passenger who minds the side of the road is set down only by a taxi facing their way", () => {
  const kerb = { ...rules, kerbShare: 1, kerbFare: 1.2 };
  const shift = new Shift(lanes, distance, everyLevel(kerb), () => 0);
  shift.start(0);
  shift.tick(1, elsewhere, 0);
  expect(shift.snapshot.rides[0]).toMatchObject({ dropoffHeading: 0, fare: 6 });
  stand(shift, standingAt(25, 0), 10_000, 2);
  shift.tick(1, drivingAt(60, 0), 15_000);

  const facingWest = { ...standingAt(25, 0), pose: { x: 25, y: 0, z: 0, yaw: Math.PI } };
  stand(shift, facingWest, 20_000, 5);
  expect(shift.snapshot.delivered).toBe(0);
  expect(shift.snapshot.lastEvent?.text).toBe("Passenger 1 wants the other side of the road");

  stand(shift, standingAt(25, 0), 30_000, 2);
  expect(shift.snapshot.delivered).toBe(1);
});
