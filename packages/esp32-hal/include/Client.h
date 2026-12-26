// Skema HAL: the Arduino core's base class of every TCP client (WiFiClient, EthernetClient).
// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include "HardwareSerial.h"
#include "IPAddress.h"

class Client : public Stream {
public:
  virtual int connect(IPAddress ip, uint16_t port) = 0;
  virtual int connect(const char *host, uint16_t port) = 0;
  using Stream::read;
  virtual int read(uint8_t *buf, size_t n) = 0;
  virtual uint8_t connected() = 0;
  virtual void stop() = 0;
  virtual operator bool() = 0;

protected:
  uint8_t *rawIPAddress(IPAddress &ip) { return ip.raw_address(); }
};
