// Servos, motors, relays and lamps. A PCA9685 on the I2C bus (a servo on channel 0 and on 15), a
// continuous servo on D9 with the Servo library, a gear motor on a TB6612 (PWM D5, AIN1 D8, AIN2 D10),
// relay inputs on D2, D4 and D7 (active LOW), a solid state relay on D12, a ULN2003 input on A3, an RGB
// module on D3, D6 and D11, and eight digits (DIN A0, CLK A1, CS A2).
#include <Servo.h>
#include <Wire.h>

Servo wheel;

void board(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(0x40);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

void pulse(uint8_t channel, unsigned us) {
  unsigned off = (unsigned long)us * 4096 / 20000;
  Wire.beginTransmission(0x40);
  Wire.write(6 + 4 * channel);
  Wire.write(0);
  Wire.write(0);
  Wire.write(off & 255);
  Wire.write(off >> 8);
  Wire.endTransmission();
}

void digits(uint8_t reg, uint8_t value) {
  digitalWrite(A2, LOW);
  shiftOut(A0, A1, MSBFIRST, reg);
  shiftOut(A0, A1, MSBFIRST, value);
  digitalWrite(A2, HIGH);
}

void setup() {
  Serial.begin(115200);
  const uint8_t outs[] = {2, 4, 5, 7, 8, 10, 12, A0, A1, A2, A3};
  const uint8_t high[] = {2, 4, 7, 12, A2};
  for (uint8_t p : high) digitalWrite(p, HIGH);
  for (uint8_t p : outs) pinMode(p, OUTPUT);
  Wire.begin();
  board(0x00, 0x10);  // sleep, to set the rate
  board(0xFE, 121);   // 50 Hz
  board(0x00, 0x20);
  pulse(0, 1500);
  pulse(15, 2400);
  wheel.attach(9);
  wheel.writeMicroseconds(1500);
  digits(0x0F, 0);
  digits(0x09, 0xFF);
  digits(0x0B, 7);
  digits(0x0A, 8);
  for (uint8_t i = 0; i < 8; i++) digits(i + 1, i + 1);
  digits(0x0C, 1);
  analogWrite(11, 255);
  Serial.println("at=1");
  delay(1000);
  pulse(0, 544);
  wheel.writeMicroseconds(2300);
  digitalWrite(8, HIGH);
  analogWrite(5, 128);
  digitalWrite(4, LOW);
  digitalWrite(12, LOW);
  digitalWrite(A3, HIGH);
  analogWrite(3, 255);
  analogWrite(6, 64);
  analogWrite(11, 0);
  Serial.println("at=2");
}

void loop() {}
