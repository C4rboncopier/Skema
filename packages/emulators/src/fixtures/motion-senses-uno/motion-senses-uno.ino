// AS5600, QMC5883L, MLX90614 and DS3231 on the I2C bus, a MAX6675 on the SPI bus (CS D10), analog
// sensors on A0 to A3, and D2 to D9 as inputs with their pull-ups.
#include <SPI.h>
#include <Wire.h>

uint8_t in[8];

void read(uint8_t address, uint8_t reg, uint8_t n, bool stop) {
  Wire.beginTransmission(address);
  Wire.write(reg);
  Wire.endTransmission(stop);
  Wire.requestFrom(address, n);
  for (uint8_t i = 0; i < n; i++) in[i] = Wire.read();
}

void say(const char *key, long value) {
  Serial.print(key);
  Serial.print('=');
  Serial.print(value);
  Serial.print(' ');
}

void setup() {
  Serial.begin(115200);
  for (uint8_t p = 2; p <= 9; p++) pinMode(p, INPUT_PULLUP);
  digitalWrite(10, HIGH);
  pinMode(10, OUTPUT);
  SPI.begin();
  Wire.begin();
  Wire.beginTransmission(0x0D);
  Wire.write(0x09);
  Wire.write(0x1D);  // continuous, 200 Hz, 8 gauss
  Wire.endTransmission();
}

void loop() {
  read(0x36, 0x0C, 2, true);
  say("angle", in[0] << 8 | in[1]);
  read(0x0D, 0x00, 6, true);
  float x = (int16_t)(in[1] << 8 | in[0]), y = (int16_t)(in[3] << 8 | in[2]);
  long heading = lround(atan2(-x, y) * 57.29578);
  say("heading", heading < 0 ? heading + 360 : heading);
  read(0x5A, 0x07, 3, false);
  say("object", lround((in[1] << 8 | in[0]) * 0.2 - 2731.5));
  read(0x68, 0x00, 3, true);
  say("sec", (in[0] >> 4) * 10 + (in[0] & 15));
  SPI.beginTransaction(SPISettings(4000000, MSBFIRST, SPI_MODE1));
  digitalWrite(10, LOW);
  unsigned raw = SPI.transfer16(0);
  digitalWrite(10, HIGH);
  SPI.endTransaction();
  say("hot", raw & 4 ? -1 : (raw >> 3) / 4);
  say("a0", analogRead(A0));
  say("a1", analogRead(A1));
  say("a2", analogRead(A2));
  say("a3", analogRead(A3));
  for (uint8_t p = 2; p <= 9; p++) {
    char key[3] = {'d', (char)('0' + p), 0};
    say(key, digitalRead(p));
  }
  Serial.println();
  delay(250);
}
