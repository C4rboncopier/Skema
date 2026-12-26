// A stepper on D8 to D11, an encoder on D2 and D3, a button on D4 with its own pull-down resistor,
// an open collector on D5 with INPUT_PULLUP, a contact on D6 and analog values on A0 to A3.
#include <Stepper.h>

Stepper motor(2048, 8, 10, 9, 11);
volatile int clicks = 0;

void onClk() { clicks += digitalRead(3) ? 1 : -1; }

void setup() {
  Serial.begin(115200);
  pinMode(5, INPUT_PULLUP);
  pinMode(6, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(2), onClk, FALLING);
  motor.setSpeed(12);
}

void loop() {
  motor.step(32);
  Serial.print("clicks=");
  Serial.print(clicks);
  Serial.print(" btn=");
  Serial.print(digitalRead(4));
  Serial.print(" d5=");
  Serial.print(digitalRead(5));
  Serial.print(" d6=");
  Serial.print(digitalRead(6));
  for (uint8_t i = 0; i < 4; i++) {
    Serial.print(" a");
    Serial.print(i);
    Serial.print('=');
    Serial.print(analogRead(A0 + i));
  }
  Serial.println();
}
