// Skema ESP32 HAL: IPAddress (IPv4).
// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include "Print.h"

class IPAddress : public Printable {
public:
  IPAddress() : addr_(0) {}
  IPAddress(uint8_t a, uint8_t b, uint8_t c, uint8_t d)
      : addr_((uint32_t)a | ((uint32_t)b << 8) | ((uint32_t)c << 16) | ((uint32_t)d << 24)) {}
  IPAddress(uint32_t raw) : addr_(raw) {}
  // From four bytes in memory. A template, so that IPAddress(0) stays a number.
  template <class T> IPAddress(const T *bytes) : IPAddress(bytes[0], bytes[1], bytes[2], bytes[3]) {
    static_assert(sizeof(T) == 1, "an address is four bytes");
  }
  uint8_t operator[](int i) const { return (uint8_t)(addr_ >> (8 * i)); }
  uint8_t &operator[](int i) { return raw_address()[i]; }
  uint8_t *raw_address() { return reinterpret_cast<uint8_t *>(&addr_); }
  operator uint32_t() const { return addr_; }
  bool operator==(const IPAddress &o) const { return addr_ == o.addr_; }
  String toString() const {
    char buf[16];
    snprintf(buf, sizeof(buf), "%u.%u.%u.%u", (*this)[0], (*this)[1], (*this)[2], (*this)[3]);
    return String(buf);
  }

  size_t printTo(Print &p) const override { return p.print(toString()); }

private:
  uint32_t addr_;
};

inline const IPAddress INADDR_NONE(0, 0, 0, 0);
