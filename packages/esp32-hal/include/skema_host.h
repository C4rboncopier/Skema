// Skema ESP32 HAL: functions the simulator provides to a sketch compiled to WebAssembly
// (ADR-046). Everything a sketch does to hardware or the network goes through these imports.
// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include <stdint.h>
#include <stddef.h>

#define SKEMA_IMPORT(name) __attribute__((import_module("skema"), import_name(#name)))

#ifdef __cplusplus
extern "C" {
#endif

SKEMA_IMPORT(pin_mode) void skema_pin_mode(int32_t pin, int32_t mode);
SKEMA_IMPORT(digital_write) void skema_digital_write(int32_t pin, int32_t value);
// PWM on an output pin: duty 0..1, for `ms` milliseconds (0 = until the pin is written again).
SKEMA_IMPORT(pwm_write) void skema_pwm_write(int32_t pin, double hz, double duty, int32_t ms);
// A steady voltage from the chip's DAC: 0..1 of its supply, until the pin is used otherwise.
SKEMA_IMPORT(dac_write) void skema_dac_write(int32_t pin, double level);
SKEMA_IMPORT(digital_read) int32_t skema_digital_read(int32_t pin);
SKEMA_IMPORT(analog_read) int32_t skema_analog_read(int32_t pin);
SKEMA_IMPORT(sleep_us) void skema_sleep_us(int64_t us);
// As sleep_us, but wakes at the first edge on one of `n` pins. Returns 1 when an edge woke it.
SKEMA_IMPORT(wait_pins) int32_t skema_wait_pins(int64_t us, const uint8_t *pins, int32_t n);
SKEMA_IMPORT(micros) int64_t skema_micros(void);
SKEMA_IMPORT(seed) uint32_t skema_seed(void);

SKEMA_IMPORT(serial_write) void skema_serial_write(int32_t port, const uint8_t *data, int32_t len);
SKEMA_IMPORT(serial_available) int32_t skema_serial_available(int32_t port);
SKEMA_IMPORT(serial_read) int32_t skema_serial_read(int32_t port);

SKEMA_IMPORT(i2c) int32_t skema_i2c(int32_t addr, const uint8_t *wbuf, int32_t wlen, uint8_t *rbuf,
                                    int32_t rlen);

// Colour bytes for a WS2812 strip on a pin, in the order they go over the wire.
SKEMA_IMPORT(neopixel) void skema_neopixel(int32_t pin, const uint8_t *data, int32_t len);
// The LED matrix on the board: one byte per dot, row by row, 1 = lit.
SKEMA_IMPORT(dots) void skema_dots(const uint8_t *lit, int32_t cols, int32_t rows);

// Full-duplex transfer of len bytes on the SPI bus made of these GPIOs; the chip select is a GPIO.
SKEMA_IMPORT(spi)
void skema_spi(int32_t sck, int32_t miso, int32_t mosi, const uint8_t *wbuf, uint8_t *rbuf,
               int32_t len);

SKEMA_IMPORT(wifi_begin)
void skema_wifi_begin(const char *ssid, int32_t ssid_len, const char *pass, int32_t pass_len);
SKEMA_IMPORT(wifi_disconnect) void skema_wifi_disconnect(void);
SKEMA_IMPORT(wifi_status) int32_t skema_wifi_status(void);
SKEMA_IMPORT(wifi_ip) uint32_t skema_wifi_ip(void);
SKEMA_IMPORT(wifi_rssi) int32_t skema_wifi_rssi(void);

SKEMA_IMPORT(mqtt_new) int32_t skema_mqtt_new(void);
// Blocks until CONNACK or failure. Returns 0 (connected) or a PubSubClient state code.
SKEMA_IMPORT(mqtt_connect)
int32_t skema_mqtt_connect(int32_t h, const char *client_id, const char *host, int32_t port,
                           const char *user, const char *pass, const char *will_topic,
                           const uint8_t *will_msg, int32_t will_len, int32_t will_qos,
                           int32_t will_retain, int32_t keep_alive, int32_t clean_session);
SKEMA_IMPORT(mqtt_connected) int32_t skema_mqtt_connected(int32_t h);
SKEMA_IMPORT(mqtt_publish)
int32_t skema_mqtt_publish(int32_t h, const char *topic, const uint8_t *payload, int32_t len,
                           int32_t retain, int32_t qos);
SKEMA_IMPORT(mqtt_subscribe) int32_t skema_mqtt_subscribe(int32_t h, const char *topic, int32_t qos);
SKEMA_IMPORT(mqtt_unsubscribe) int32_t skema_mqtt_unsubscribe(int32_t h, const char *topic);
// Copies the next received message: returns 1 (lens[0] = topic, lens[1] = payload length),
// 0 if none, -1 if the connection is gone. Topic is NUL-terminated.
SKEMA_IMPORT(mqtt_next)
int32_t skema_mqtt_next(int32_t h, char *topic, int32_t topic_cap, uint8_t *payload,
                        int32_t payload_cap, int32_t *lens);
SKEMA_IMPORT(mqtt_disconnect) void skema_mqtt_disconnect(int32_t h);

// Blocks until the response. Returns the status code or a negative HTTPClient error.
SKEMA_IMPORT(http_request)
int32_t skema_http_request(const char *method, const char *url, const char *headers,
                           const uint8_t *body, int32_t body_len, int32_t timeout_ms);
// Copies the last response body; returns its full length.
SKEMA_IMPORT(http_body) int32_t skema_http_body(uint8_t *buf, int32_t cap);

SKEMA_IMPORT(tcp_connect) int32_t skema_tcp_connect(const char *host, int32_t port);
SKEMA_IMPORT(tcp_write) int32_t skema_tcp_write(int32_t h, const uint8_t *data, int32_t len);
SKEMA_IMPORT(tcp_available) int32_t skema_tcp_available(int32_t h);
SKEMA_IMPORT(tcp_read) int32_t skema_tcp_read(int32_t h, uint8_t *buf, int32_t cap);
SKEMA_IMPORT(tcp_connected) int32_t skema_tcp_connected(int32_t h);
SKEMA_IMPORT(tcp_stop) void skema_tcp_stop(int32_t h);
// Server side (WiFiServer): listen on a port of this board; accept returns a connection handle
// (usable with tcp_write/tcp_read/tcp_available/tcp_connected/tcp_stop) or -1 when none waits.
SKEMA_IMPORT(tcp_listen) int32_t skema_tcp_listen(int32_t port);
SKEMA_IMPORT(tcp_accept) int32_t skema_tcp_accept(int32_t h);
SKEMA_IMPORT(tcp_unlisten) void skema_tcp_unlisten(int32_t h);

// Camera (ESP32-CAM, ADR-095). init returns an esp_err_t (0 = ok, 0x105 = sensor not found).
// param ids for cam_set: 1 framesize, 2 quality, 3 vflip, 4 hmirror, 5 special_effect, 6 brightness,
// 7 contrast, 8 saturation, 9 other.
SKEMA_IMPORT(cam_init)
int32_t skema_cam_init(int32_t framesize, int32_t quality, int32_t pixformat, int32_t pins_ok);
SKEMA_IMPORT(cam_deinit) void skema_cam_deinit(void);
SKEMA_IMPORT(cam_set) int32_t skema_cam_set(int32_t param, int32_t value);
// Waits for the next frame. Returns its length (0 = no picture, -1 = not initialised) and fills
// info[0..3] = width, height, pixel format, frame index; cam_copy then copies the bytes.
SKEMA_IMPORT(cam_capture) int32_t skema_cam_capture(int32_t *info);
SKEMA_IMPORT(cam_copy) int32_t skema_cam_copy(uint8_t *buf, int32_t cap);

// Virtual SD card (SD_MMC / SD). mode for sd_open: 0 read, 1 write (truncate), 2 append.
SKEMA_IMPORT(sd_begin) int32_t skema_sd_begin(void);
SKEMA_IMPORT(sd_end) void skema_sd_end(void);
SKEMA_IMPORT(sd_total) int64_t skema_sd_total(void);
SKEMA_IMPORT(sd_used) int64_t skema_sd_used(void);
SKEMA_IMPORT(sd_exists) int32_t skema_sd_exists(const char *path);
SKEMA_IMPORT(sd_remove) int32_t skema_sd_remove(const char *path);
SKEMA_IMPORT(sd_mkdir) int32_t skema_sd_mkdir(const char *path);
SKEMA_IMPORT(sd_rmdir) int32_t skema_sd_rmdir(const char *path);
// Returns a handle, -1 on failure, -2 if the path is a folder.
SKEMA_IMPORT(sd_open) int32_t skema_sd_open(const char *path, int32_t mode);
SKEMA_IMPORT(sd_size) int32_t skema_sd_size(int32_t h);
SKEMA_IMPORT(sd_read) int32_t skema_sd_read(int32_t h, uint8_t *buf, int32_t cap);
SKEMA_IMPORT(sd_write) int32_t skema_sd_write(int32_t h, const uint8_t *buf, int32_t len);
SKEMA_IMPORT(sd_seek) int32_t skema_sd_seek(int32_t h, int32_t pos);
SKEMA_IMPORT(sd_flush) void skema_sd_flush(int32_t h);
SKEMA_IMPORT(sd_close) void skema_sd_close(int32_t h);
SKEMA_IMPORT(sd_list) int32_t skema_sd_list(const char *path);
// Next folder entry: copies its name, info = {is_directory, size}. 1 = got one, 0 = no more.
SKEMA_IMPORT(sd_next) int32_t skema_sd_next(int32_t h, char *name, int32_t cap, int32_t *info);

#ifdef __cplusplus
}
#endif
