// Reads a BME280, MPU6050, BH1750 and TCS34725 on I2C and a DS18B20 on D2 by their registers,
// the way the usual libraries do, and prints one line of raw values each round.
#include <Wire.h>

void put(uint8_t addr, uint8_t reg, uint8_t value) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(value);
  Wire.endTransmission();
}

uint32_t get(uint8_t addr, uint8_t reg, uint8_t count) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.endTransmission();
  Wire.requestFrom(addr, count);
  uint32_t v = 0;
  while (count--) v = (v << 8) | (uint8_t)Wire.read();
  return v;
}

uint16_t le16(uint8_t addr, uint8_t reg) {
  uint16_t v = get(addr, reg, 2);
  return (v << 8) | (v >> 8);
}

void show(const char *name, long value) {
  Serial.print(name);
  Serial.print('=');
  Serial.print(value);
  Serial.print(' ');
}

// One-wire on PD2 with the timing of the OneWire library.
#define DQ_LOW() (PORTD &= ~4, DDRD |= 4)
#define DQ_HIGH() (PORTD |= 4)
#define DQ_FREE() (DDRD &= ~4, PORTD &= ~4)
#define DQ_READ() ((PIND >> 2) & 1)

bool owReset() {
  DQ_FREE();
  // Without a pull-up the line never rises: nobody is there.
  uint8_t tries = 125;
  do {
    if (--tries == 0) return false;
    delayMicroseconds(2);
  } while (!DQ_READ());
  DQ_LOW();
  delayMicroseconds(480);
  noInterrupts();
  DQ_FREE();
  delayMicroseconds(70);
  bool present = !DQ_READ();
  interrupts();
  delayMicroseconds(410);
  return present;
}

void owWriteBit(bool bit) {
  noInterrupts();
  DQ_LOW();
  delayMicroseconds(bit ? 10 : 65);
  DQ_HIGH();
  interrupts();
  delayMicroseconds(bit ? 55 : 5);
}

bool owReadBit() {
  noInterrupts();
  DQ_LOW();
  delayMicroseconds(3);
  DQ_FREE();
  delayMicroseconds(10);
  bool bit = DQ_READ();
  interrupts();
  delayMicroseconds(53);
  return bit;
}

void owWrite(uint8_t v) {
  for (uint8_t i = 0; i < 8; i++) owWriteBit((v >> i) & 1);
  DQ_FREE();
}

uint8_t owRead() {
  uint8_t v = 0;
  for (uint8_t i = 0; i < 8; i++) v |= owReadBit() << i;
  return v;
}

uint8_t crc8(const uint8_t *p, uint8_t n) {
  uint8_t crc = 0;
  while (n--) {
    uint8_t b = *p++;
    for (uint8_t i = 0; i < 8; i++) {
      uint8_t mix = (crc ^ b) & 1;
      crc >>= 1;
      if (mix) crc ^= 0x8C;
      b >>= 1;
    }
  }
  return crc;
}

uint8_t rom[4][8];

// Finds every sensor on the bus with the search of application note 187.
uint8_t owSearch() {
  uint8_t found = 0;
  int8_t lastFork = -1;
  uint8_t cur[8] = {0};
  do {
    int8_t fork = -1;
    if (!owReset()) return found;
    owWrite(0xF0);
    for (uint8_t i = 0; i < 64; i++) {
      bool a = owReadBit(), b = owReadBit();
      if (a && b) return found;
      bool dir;
      if (a != b) dir = a;
      else {
        dir = (int8_t)i < lastFork ? (cur[i / 8] >> (i % 8)) & 1 : (int8_t)i == lastFork;
        if (!dir) fork = i;
      }
      if (dir) cur[i / 8] |= 1 << (i % 8);
      else cur[i / 8] &= ~(1 << (i % 8));
      owWriteBit(dir);
      DQ_FREE();
    }
    memcpy(rom[found++], cur, 8);
    lastFork = fork;
  } while (lastFork >= 0 && found < 4);
  return found;
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  put(0x76, 0xF2, 0x01);
  put(0x76, 0xF4, 0x27);
  put(0x68, 0x6B, 0x00);
  Wire.beginTransmission(0x23);
  Wire.write(0x10);
  Wire.endTransmission();
  put(0x29, 0x80 | 0x01, 0xC0);  // 64 cycles
  put(0x29, 0x80 | 0x0F, 0x01);  // gain 4
  put(0x29, 0x80 | 0x00, 0x03);
}

void loop() {
  show("bmeId", get(0x76, 0xD0, 1));
  uint32_t rawP = get(0x76, 0xF7, 3) >> 4, rawT = get(0x76, 0xFA, 3) >> 4;
  uint16_t rawH = get(0x76, 0xFD, 2);
  double fine = (rawT / 16384.0 - le16(0x76, 0x88) / 1024.0) * le16(0x76, 0x8A);
  show("t", fine / 51.2);
  show("p", (1048576.0 - rawP) * 6250.0 / le16(0x76, 0x8E));
  show("h", rawH * (le16(0x76, 0xE1) / 65536.0));

  show("mpuId", get(0x68, 0x75, 1));
  show("ax", (int16_t)get(0x68, 0x3B, 2));
  show("ay", (int16_t)get(0x68, 0x3D, 2));
  show("az", (int16_t)get(0x68, 0x3F, 2));
  show("gz", (int16_t)get(0x68, 0x47, 2));

  Wire.requestFrom(0x23, 2);
  uint16_t lux = Wire.read() << 8;
  lux |= Wire.read();
  show("lux", lux / 1.2);

  show("tcsId", get(0x29, 0x80 | 0x12, 1));
  show("clear", le16(0x29, 0x80 | 0x14));
  show("red", le16(0x29, 0x80 | 0x16));
  show("blue", le16(0x29, 0x80 | 0x1A));

  uint8_t n = owSearch();
  show("ds", n);
  if (n) {
    owReset();
    owWrite(0xCC);
    owWrite(0x44);
    uint16_t waited = 0;
    while (!owReadBit() && waited < 900) {
      delay(1);
      waited++;
    }
    show("wait", waited);
    for (uint8_t s = 0; s < n; s++) {
      uint8_t pad[9];
      owReset();
      owWrite(0x55);
      for (uint8_t i = 0; i < 8; i++) owWrite(rom[s][i]);
      owWrite(0xBE);
      for (uint8_t i = 0; i < 9; i++) pad[i] = owRead();
      bool ok = crc8(rom[s], 7) == rom[s][7] && crc8(pad, 8) == pad[8];
      show(s ? "ds2" : "ds1", ok ? (int16_t)(pad[0] | pad[1] << 8) * 100L / 16 : -9999);
    }
  }
  Serial.println();
}
