// Step, direction and enable on D2, D5 and D8 (A4988, DRV8825, TB6600, CNC shield), and the Stepper
// library on two motors: a 28BYJ-48 on a ULN2003 (IN1 to IN4 on A0 to A3) and a NEMA 17 on the two
// bridges of a TB6612 (D3, D4, D6, D7). Each goes 200 steps one way and 50 back.
#include <Stepper.h>

Stepper geared(2048, A0, A2, A1, A3);
Stepper bridge(200, 3, 4, 6, 7);

void steps(int n, bool forward) {
  digitalWrite(5, forward);
  for (int i = 0; i < n; i++) {
    digitalWrite(2, HIGH);
    delayMicroseconds(5);
    digitalWrite(2, LOW);
    geared.step(forward ? 1 : -1);
    bridge.step(forward ? 1 : -1);
    delayMicroseconds(500);
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT);
  pinMode(5, OUTPUT);
  pinMode(8, OUTPUT);
  digitalWrite(8, LOW);
  geared.setSpeed(12);
  bridge.setSpeed(120);
  delay(20);
  steps(200, true);
  Serial.println("at=200");
  delay(500);
  steps(50, false);
  Serial.println("at=150");
  delay(500);
  digitalWrite(8, HIGH);
  steps(20, true);
  Serial.println("at=0");
}

void loop() {}
