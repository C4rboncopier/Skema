// Skema ESP32 HAL: WiFi (station mode) and WiFiClient (TCP) on the simulated network.
// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <Arduino.h>
#include "Client.h"

#ifdef SKEMA_UNO_R4_MINIMA
#error "The Uno R4 Minima has no Wi-Fi. Use the Uno R4 WiFi for this sketch."
#endif

typedef enum {
  WL_IDLE_STATUS = 0,
  WL_NO_SSID_AVAIL = 1,
  WL_SCAN_COMPLETED = 2,
  WL_CONNECTED = 3,
  WL_CONNECT_FAILED = 4,
  WL_CONNECTION_LOST = 5,
  WL_DISCONNECTED = 6,
  WL_NO_MODULE = 255,
} wl_status_t;

typedef enum { WIFI_OFF = 0, WIFI_STA = 1, WIFI_AP = 2, WIFI_AP_STA = 3 } wifi_mode_t;

class WiFiClass {
public:
  wl_status_t begin(const char *ssid, const char *pass = nullptr);
  wl_status_t begin(const String &ssid, const String &pass) {
    return begin(ssid.c_str(), pass.c_str());
  }
  bool disconnect(bool wifiOff = false, bool eraseAp = false);
  bool reconnect();
  wl_status_t status();
  bool isConnected() { return status() == WL_CONNECTED; }
  IPAddress localIP();
  IPAddress gatewayIP();
  IPAddress subnetMask() { return IPAddress(255, 255, 255, 0); }
  int32_t RSSI();
#ifdef SKEMA_UNO_R4
  const char *SSID() { return ssid_.c_str(); }
  const char *firmwareVersion() { return "0.4.1"; }
  uint8_t *macAddress(uint8_t *mac) {
    static const uint8_t own[6] = {0x34, 0xb7, 0xda, 0, 0, 1};
    memcpy(mac, own, 6);
    return mac;
  }
#else
  String SSID() { return ssid_; }
#endif
  String macAddress();
  bool mode(wifi_mode_t m) {
    mode_ = m;
    return true;
  }
  wifi_mode_t getMode() { return mode_; }
  bool setHostname(const char *name) {
    hostname_ = name;
    return true;
  }
  bool hostname(const char *name) { return setHostname(name); }
  String hostname() { return hostname_; }
  const char *getHostname() { return hostname_.c_str(); }
  void setAutoReconnect(bool v) {}
  void persistent(bool v) {}
  void setSleep(bool v) {}
  uint8_t waitForConnectResult(unsigned long timeoutMs = 60000);

private:
  String ssid_;
  String pass_;
#ifdef SKEMA_ESP8266
  String hostname_ = "ESP-SKEMA";
#elif defined(SKEMA_UNO_R4)
  String hostname_ = "uno-r4";
#else
  String hostname_ = "esp32";
#endif
  wifi_mode_t mode_ = WIFI_STA;
};

extern WiFiClass WiFi;

class WiFiClient : public Client {
public:
  WiFiClient() {}
  ~WiFiClient() override {}
  int connect(const char *host, uint16_t port) override;
  int connect(IPAddress ip, uint16_t port) override;
  size_t write(uint8_t b) override { return write(&b, 1); }
  size_t write(const uint8_t *buf, size_t n) override;
  using Print::write;
  int available() override;
  int read() override;
  int read(uint8_t *buf, size_t n) override;
  int peek() override;
  uint8_t connected() override;
  void stop() override;
  operator bool() override { return connected(); }
  void setTimeout(unsigned long ms) { Stream::setTimeout(ms); }
  void setNoDelay(bool) {}

private:
  friend class WiFiServer;
  explicit WiFiClient(int handle) : handle_(handle) {}
  int handle_ = -1;
  int peeked_ = -1;
};

// A TCP server on this board's address (Arduino-ESP32 WiFiServer): connections wait until the
// sketch takes them with available() / accept().
class WiFiServer {
public:
  WiFiServer(uint16_t port = 80, uint8_t maxClients = 4) : port_(port) {}
  ~WiFiServer() { end(); }
  void begin(uint16_t port = 0);
  void begin(uint16_t port, int) { begin(port); }
  void end();
  void close() { end(); }
  void stop() { end(); }
  WiFiClient accept();
  WiFiClient available() { return accept(); }
  bool hasClient();
  void setNoDelay(bool) {}
  operator bool() { return handle_ >= 0; }
  uint16_t port() const { return port_; }

private:
  uint16_t port_;
  int handle_ = -1;
  int pending_ = -1;
};

typedef WiFiClient WiFiClientSecure;
