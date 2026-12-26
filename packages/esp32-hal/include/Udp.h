// Skema HAL: the Arduino core's base class of the UDP sockets that libraries bring.
// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include "HardwareSerial.h"
#include "IPAddress.h"

class UDP : public Stream {
public:
  virtual uint8_t begin(uint16_t port) = 0;
  virtual uint8_t beginMulticast(IPAddress, uint16_t) { return 0; }
  virtual void stop() = 0;
  virtual int beginPacket(IPAddress ip, uint16_t port) = 0;
  virtual int beginPacket(const char *host, uint16_t port) = 0;
  virtual int endPacket() = 0;
  virtual int parsePacket() = 0;
  using Stream::read;
  virtual int read(unsigned char *buf, size_t n) = 0;
  virtual int read(char *buf, size_t n) = 0;
  virtual IPAddress remoteIP() = 0;
  virtual uint16_t remotePort() = 0;

protected:
  uint8_t *rawIPAddress(IPAddress &ip) { return ip.raw_address(); }
};
