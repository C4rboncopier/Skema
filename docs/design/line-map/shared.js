// Theme from the address, icons, and the real parking sensor sketch with simple colouring.
const theme = new URLSearchParams(location.search).get('theme') ?? 'dark'
document.documentElement.dataset.theme = theme
for (const e of document.querySelectorAll('i[data-i]'))
  e.outerHTML = `<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[e.dataset.i]}</svg>`
for (const e of document.querySelectorAll('img[data-scene]'))
  e.src = `assets/${e.dataset.scene}-${theme}.${e.dataset.ext ?? 'jpg'}`
const CODE = `const int TRIG_PIN = 9;
const int ECHO_PIN = 10;

void setup() {
  Serial.begin(9600);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
}

void loop() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  long us = pulseIn(ECHO_PIN, HIGH, 30000);
  int cm = us == 0 ? 400 : us / 58;
  Serial.print("{\\"cm\\":");
  Serial.print(cm);
  Serial.println("}");
  delay(1000);
}`
const paint = (l) =>
  l
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(
      /("(?:\\.|[^"])*")|\b(const|int|void|unsigned|long)\b|\b(\d+(?:UL)?)\b|\b(HIGH|LOW|INPUT|OUTPUT)\b|\b([a-zA-Z]+)(?=\()/g,
      (m, s, k, n, c) => `<span class="${s ? 's' : k ? 'k' : n ? 'n' : c ? 'c' : 'f'}">${m}</span>`,
    )
for (const e of document.querySelectorAll('[data-code]'))
  e.innerHTML = CODE.split('\n')
    .map(
      (l, n) =>
        `<div class="ln${n + 1 === +e.dataset.code ? ' now' : ''}"><b>${n + 1}</b><span>${paint(l) || ' '}</span></div>`,
    )
    .join('')
