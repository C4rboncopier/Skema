// Skema HAL: EEPROM. It starts empty (0xFF) in every run.
// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <Arduino.h>

class EEPROMClass {
public:
  EEPROMClass() { memset(data_, 0xff, sizeof(data_)); }
  bool begin(size_t = 0) { return true; }
  bool commit() { return true; }
  void end() {}
  uint16_t length() const { return sizeof(data_); }
  uint8_t read(int at) const { return in(at, 1) ? data_[at] : 0xff; }
  void write(int at, uint8_t value) {
    if (in(at, 1)) data_[at] = value;
  }
  void update(int at, uint8_t value) { write(at, value); }
  uint8_t &operator[](int at) { return data_[in(at, 1) ? at : 0]; }
  template <class T> T &get(int at, T &value) {
    if (in(at, sizeof(T))) memcpy((void *)&value, data_ + at, sizeof(T));
    return value;
  }
  template <class T> const T &put(int at, const T &value) {
    if (in(at, sizeof(T))) memcpy(data_ + at, (const void *)&value, sizeof(T));
    return value;
  }

private:
  bool in(int at, size_t n) const { return at >= 0 && at + n <= sizeof(data_); }
#ifdef SKEMA_UNO_R4
  uint8_t data_[8192];
#else
  uint8_t data_[4096];
#endif
};

inline EEPROMClass EEPROM;
