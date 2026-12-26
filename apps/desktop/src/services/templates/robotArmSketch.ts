/** The sketch of the project; `tools/templates/build-fixtures.mjs` builds the test's copy from it. */
export const ROBOT_ARM_UNO = String.raw`// Robot arm: picks up a steel disc with a magnet, turns, puts it down, and brings it back.
// CNC shield: X turns the base, Y lifts the shoulder, Z lifts the elbow. A relay on A3 switches
// the magnet. The arm has no end switches: it starts with the upper arm upright and the forearm
// level, and the sketch counts the steps from there.

const int JOINTS = 3; // base, shoulder, elbow
const int STEP_PIN[JOINTS] = {2, 3, 4};
const int DIR_PIN[JOINTS] = {5, 6, 7};
const int ENABLE_PIN = 8; // LOW switches the motor drivers on
const int MAGNET_PIN = A3;

// 200 steps in a turn, 4 microsteps in a step (jumpers on the shield), 10 to 1 gears in the joints
const float STEPS_PER_DEGREE = 200.0 * 4 * 10 / 360;
const float TOP_SPEED = 2000;     // microsteps per second
const float ACCELERATION = 5000;  // microsteps per second, every second

// Sizes in millimetres
const float SHOULDER_HEIGHT = 158;
const float UPPER_ARM = 140;
const float FOREARM = 120;
const float TOOL = 62;     // from the end of the forearm down to the face of the magnet
const float DISC = 5;      // thickness of the disc

const float REACH = 200;   // from the middle of the base to the disc
const float LEFT = -40;    // degrees of the base
const float RIGHT = 40;

long at[JOINTS] = {0, 0, 0}; // where each joint is, in microsteps

// Moves all joints at once. They start, speed up, slow down and stop together.
void moveJoints(const float degrees[JOINTS]) {
  long way[JOINTS];
  long longest = 0;
  for (int j = 0; j < JOINTS; j++) {
    long target = lround(degrees[j] * STEPS_PER_DEGREE);
    way[j] = labs(target - at[j]);
    digitalWrite(DIR_PIN[j], target > at[j] ? HIGH : LOW);
    at[j] = target;
    longest = max(longest, way[j]);
  }
  long due[JOINTS] = {0, 0, 0};
  for (long i = 0; i < longest; i++) {
    for (int j = 0; j < JOINTS; j++) {
      due[j] += way[j];
      if (due[j] >= longest) {
        due[j] -= longest;
        digitalWrite(STEP_PIN[j], HIGH);
      }
    }
    delayMicroseconds(5);
    for (int j = 0; j < JOINTS; j++) digitalWrite(STEP_PIN[j], LOW);
    // Gentle: the speed grows from the start and shrinks towards the end.
    long fromEnd = min(i, longest - 1 - i) + 1;
    float speed = min(TOP_SPEED, sqrt(2 * ACCELERATION * fromEnd));
    delayMicroseconds(1000000.0 / speed);
  }
}

// Puts the face of the magnet at a height above the table, with the base turned.
void moveMagnet(float base, float height) {
  float up = height + TOOL - SHOULDER_HEIGHT;
  float away = sqrt(REACH * REACH + up * up);
  // Law of cosines in the triangle of upper arm, forearm and the line between their ends
  float corner = acos((UPPER_ARM * UPPER_ARM + away * away - FOREARM * FOREARM) /
                      (2 * UPPER_ARM * away));
  float upper = atan2(up, REACH) + corner; // upper arm above level
  float fore = atan2(UPPER_ARM * sin(upper) - up, REACH - UPPER_ARM * cos(upper)); // below level
  float shoulder = 90 - upper * RAD_TO_DEG;
  float elbow = shoulder - fore * RAD_TO_DEG; // this joint faces the other way: down is minus
  float target[JOINTS] = {base, shoulder, elbow};
  moveJoints(target);
}

void home() {
  float target[JOINTS] = {0, 0, 0};
  moveJoints(target);
}

void carry(float from, float to) {
  moveMagnet(from, DISC + 60);
  moveMagnet(from, DISC);
  digitalWrite(MAGNET_PIN, HIGH);
  delay(300);
  Serial.println("picked up");
  moveMagnet(from, DISC + 60);
  moveMagnet(to, DISC + 60);
  moveMagnet(to, DISC);
  digitalWrite(MAGNET_PIN, LOW);
  delay(300);
  Serial.println("put down");
  moveMagnet(to, DISC + 60);
  home();
  Serial.println("home");
}

void setup() {
  Serial.begin(9600);
  for (int j = 0; j < JOINTS; j++) {
    pinMode(STEP_PIN[j], OUTPUT);
    pinMode(DIR_PIN[j], OUTPUT);
  }
  pinMode(MAGNET_PIN, OUTPUT);
  pinMode(ENABLE_PIN, OUTPUT);
  digitalWrite(ENABLE_PIN, LOW);
  delay(500);
}

void loop() {
  carry(LEFT, RIGHT);
  delay(1000);
  carry(RIGHT, LEFT);
  delay(1000);
}
`
