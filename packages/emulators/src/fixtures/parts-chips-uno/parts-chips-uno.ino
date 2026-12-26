// An HX711 (DT D3, SCK D4), an MCP3008 on the SPI bus (CS D10) and a second one clocked by hand
// (CS D9, CLK A0, DIN A1, DOUT A2), and two MAX7219 modules in a row (DIN D7, CLK D6, CS D5).
#include <SPI.h>

long hx711() {
  while (digitalRead(3)) {}
  uint32_t v = 0;
  noInterrupts();
  for (uint8_t i = 0; i < 24; i++) {
    digitalWrite(4, HIGH);
    delayMicroseconds(1);
    v = (v << 1) | digitalRead(3);
    digitalWrite(4, LOW);
    delayMicroseconds(1);
  }
  digitalWrite(4, HIGH);
  delayMicroseconds(1);
  digitalWrite(4, LOW);
  interrupts();
  return v;
}

int adcSpi(uint8_t ch) {
  digitalWrite(10, LOW);
  SPI.transfer(1);
  uint8_t hi = SPI.transfer(0x80 | ch << 4);
  uint8_t lo = SPI.transfer(0);
  digitalWrite(10, HIGH);
  return (hi & 3) << 8 | lo;
}

uint8_t softByte(uint8_t out) {
  uint8_t in = 0;
  for (int8_t i = 7; i >= 0; i--) {
    digitalWrite(A1, (out >> i) & 1);
    digitalWrite(A0, HIGH);
    in = in << 1 | digitalRead(A2);
    digitalWrite(A0, LOW);
  }
  return in;
}

int adcSoft(uint8_t ch) {
  digitalWrite(9, LOW);
  softByte(1);
  uint8_t hi = softByte(0x80 | ch << 4);
  uint8_t lo = softByte(0);
  digitalWrite(9, HIGH);
  return (hi & 3) << 8 | lo;
}

// Registers of both modules; the first pair ends up in the far one.
void rows(uint8_t reg, uint8_t far, uint8_t near) {
  digitalWrite(5, LOW);
  shiftOut(7, 6, MSBFIRST, reg);
  shiftOut(7, 6, MSBFIRST, far);
  shiftOut(7, 6, MSBFIRST, reg);
  shiftOut(7, 6, MSBFIRST, near);
  digitalWrite(5, HIGH);
}

void setup() {
  Serial.begin(115200);
  const uint8_t outs[] = {4, 5, 6, 7, 9, 10, A0, A1};
  for (uint8_t p : outs) pinMode(p, OUTPUT);
  digitalWrite(5, HIGH);
  digitalWrite(9, HIGH);
  digitalWrite(10, HIGH);
  SPI.begin();
  rows(0x0F, 0, 0);
  rows(0x09, 0, 0);
  rows(0x0B, 7, 7);
  rows(0x0A, 3, 15);
  for (uint8_t r = 1; r <= 8; r++) rows(r, 0, 0);
  rows(1, 0x81, 0x80);
  rows(8, 0x00, 0x01);
  rows(0x0C, 1, 1);
}

void loop() {
  Serial.print("raw=");
  Serial.print(hx711());
  Serial.print(" ch0=");
  Serial.print(adcSpi(0));
  Serial.print(" ch7=");
  Serial.print(adcSpi(7));
  Serial.print(" soft=");
  Serial.println(adcSoft(0));
}
