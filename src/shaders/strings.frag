// Full-screen fragment shader: webcam video, hand skeleton and strings.
//
// Pixel sizes (line widths, end caps, spark speeds) are tuned for a 720 px tall
// image: `p` is measured in those reference pixels whatever the real
// resolution, so the look doesn't change with screen size.
//
// uLive    = (ax, ay, bx, by): ends of the string being held, 0..1, y up
// uState   = (holding, time % 600, pinned string count, full time)
// uStrings = pinned strings (ax, ay, bx, by)
// uPlucks  = last pluck of each string (t0, pos, color, dir)
// uCover   = how much of the video stays visible in x and y after the
//            "cover" crop
// uMirror  = 1 for the front camera (shown like a mirror), 0 for a back one
// uSkeleton = hand skeleton (2D canvas with alpha), above the video and
//             below the strings; uSkeletonOn = 1 to show it

precision highp float;

#define MAX_STRINGS 64
#define REF_HEIGHT 720.0

uniform sampler2D uVideo;
uniform sampler2D uSkeleton;
uniform float uSkeletonOn;
uniform float uMirror;
uniform vec2 uRes;
uniform vec2 uCover;
uniform vec4 uLive;
uniform vec4 uState;
uniform vec4 uStrings[MAX_STRINGS];
uniform vec4 uPlucks[MAX_STRINGS];

in vec2 vUv;
out vec4 fragColor;

const float PI = 3.14159265;

// The string while you hold it.
const vec3 LIVE_COLOR = vec3(1.0, 0.45, 0.95);

// Pinned strings: slightly cool white with a faint glow.
const vec3 PINNED_COLOR = vec3(0.92, 0.96, 1.0);
const float CAP_HALF = 9.0;      // half length of the end caps, px

// A segment's frame: s along the string, side perpendicular to it.
struct Frame { float s; float side; float len; };

Frame frameOf(vec2 p, vec2 a, vec2 b) {
	vec2 ab = b - a;
	float len = max(length(ab), 1e-3);
	vec2 dir = ab / len;
	vec2 ap = p - a;
	return Frame(dot(ap, dir), dot(ap, vec2(-dir.y, dir.x)), len);
}

// Distance (px) from a string wobbling between a and b.
// Standing wave: zero at the ends, largest in the middle.
float liveStringDist(vec2 p, vec2 a, vec2 b, float amplitude, float time) {
	Frame f = frameOf(p, a, b);
	float t = clamp(f.s / f.len, 0.0, 1.0);

	// two detuned harmonics: a lively shimmer rather than a clean sine
	float wave = sin(PI * t) * (
		sin(time * 23.0) * 0.7 +
		sin(time * 37.0 + t * 9.0) * 0.3
	) * amplitude;

	float beyond = max(max(-f.s, f.s - f.len), 0.0); // past the ends
	return length(vec2(f.side - wave, beyond));
}

// Pluck.
const float PLUCK_DURATION = 1.6;  // seconds until the string is still
const float PLUCK_AMPLITUDE = 14.0; // initial displacement, px
const float DAMPING = 3.2;          // decay of the fundamental
const float OMEGA = 42.0;           // oscillation speed (rad/s)

vec3 pluckColor(float i) {
	if (i < 0.5) return vec3(0.70, 1.00, 0.35); // lime
	if (i < 1.5) return vec3(1.00, 0.50, 0.85); // pink
	return vec3(0.45, 0.95, 1.00);              // cyan
}

// Perpendicular displacement of the string at t (0..1), `age` seconds after
// the pluck. Plucked at `pos`: harmonic k weighs sin(k·π·pos)/k², and higher
// harmonics die out sooner.
float vibration(float t, float age, float pos, float dir) {
	if (age < 0.0 || age > PLUCK_DURATION) return 0.0;
	float y = 0.0;
	for (int k = 1; k <= 3; k++) {
		float fk = float(k);
		float weight = sin(fk * PI * pos) / (fk * fk);
		y += weight * sin(fk * PI * t) * cos(fk * OMEGA * age) * exp(-DAMPING * fk * age);
	}
	return y * PLUCK_AMPLITUDE * dir;
}

// Sparks.
const int SPARK_COUNT = 14;
const float SPARK_LIFE = 0.8;            // longest life, s
const vec2 GRAVITY = vec2(0.0, -900.0);  // px/s², y up
const float TRAIL = 0.025;               // trail length, s

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

float segmentDist(vec2 p, vec2 a, vec2 b) {
	vec2 ab = b - a;
	float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
	return length(p - a - ab * t);
}

// Light of one pluck's sparks at pixel p.
// origin: plucked point (px); nrm: string normal; dir: side the finger went
// through; seed: different for every pluck.
float sparks(vec2 p, vec2 origin, vec2 nrm, float dir, float age, float seed) {
	if (age < 0.0 || age > SPARK_LIFE) return 0.0;
	// early out: no spark travels farther than ~600 px
	if (length(p - origin) > 600.0) return 0.0;

	float light = 0.0;
	for (int k = 0; k < SPARK_COUNT; k++) {
		float fk = float(k);
		float h1 = hash(vec2(seed, fk));
		float h2 = hash(vec2(fk, seed + 7.31));
		float h3 = hash(vec2(seed + fk, 3.17));

		float life = mix(0.35, 1.0, h3) * SPARK_LIFE;
		if (age > life) continue;

		float angle = h1 * 2.0 * PI;
		vec2 heading = normalize(vec2(cos(angle), sin(angle)) + nrm * dir * 0.9);
		vec2 v0 = heading * mix(80.0, 320.0, h2);

		vec2 head = origin + v0 * age + 0.5 * GRAVITY * age * age;
		float tailAge = max(age - TRAIL, 0.0);
		vec2 tail = origin + v0 * tailAge + 0.5 * GRAVITY * tailAge * tailAge;

		float d = segmentDist(p, tail, head);
		float alive = 1.0 - age / life;
		float flicker = 0.65 + 0.35 * sin(age * 70.0 + fk * 2.3);
		light += (smoothstep(1.0, 0.0, d) + exp(-d * 0.7) * 0.3) * alive * flicker;
	}
	return light;
}

// Continuous sparks along the held string. Each particle is reborn every
// LIVE_SPARK_LIFE seconds (staggered) at a random point on the string and
// drifts down slowly: a fizz while you hold it.
const int LIVE_SPARK_COUNT = 12;
const float LIVE_SPARK_LIFE = 0.5;

float liveSparks(vec2 p, vec2 a, vec2 b, float time) {
	vec2 ab = b - a;
	float len = length(ab);
	if (len < 1.0) return 0.0;
	// early out: pixels far from the string
	if (segmentDist(p, a, b) > 120.0) return 0.0;

	vec2 along = ab / len;
	vec2 nrm = vec2(-along.y, along.x);
	float light = 0.0;
	for (int k = 0; k < LIVE_SPARK_COUNT; k++) {
		float fk = float(k);
		float phase = time / LIVE_SPARK_LIFE + fk / float(LIVE_SPARK_COUNT);
		float birth = floor(phase); // identifies this "life"
		float age = fract(phase) * LIVE_SPARK_LIFE;

		float h1 = hash(vec2(birth, fk));
		float h2 = hash(vec2(fk + 0.37, birth));
		float h3 = hash(vec2(birth + 5.1, fk + 2.9));

		vec2 origin = mix(a, b, 0.05 + 0.9 * h1);
		vec2 v0 = nrm * (h2 * 2.0 - 1.0) * 90.0 + along * (h3 * 2.0 - 1.0) * 40.0;
		vec2 head = origin + v0 * age + 0.5 * GRAVITY * 0.35 * age * age;

		float d = length(p - head);
		float alive = 1.0 - age / LIVE_SPARK_LIFE;
		light += (smoothstep(1.3, 0.0, d) + exp(-d * 0.8) * 0.25) * alive;
	}
	return light;
}

// Pinned string: line + caps at the ends.
// The vibration moves the line sideways (the caps stay put).
// Returns (distance to the line, distance to the caps).
vec2 pinnedStringDist(vec2 p, vec2 a, vec2 b, vec4 pluck, float now) {
	Frame f = frameOf(p, a, b);
	float t = clamp(f.s / f.len, 0.0, 1.0);
	float wave = vibration(t, now - pluck.x, pluck.y, pluck.w);
	float beyond = max(max(-f.s, f.s - f.len), 0.0);
	float side = f.side - wave;
	float line = length(vec2(side, beyond));

	// caps: longer bars at the two ends
	float capSide = max(abs(f.side) - CAP_HALF, 0.0);
	float cap = min(length(vec2(f.s, capSide)), length(vec2(f.s - f.len, capSide)));

	return vec2(line, cap);
}

void main() {
	vec2 res = vec2(REF_HEIGHT * uRes.x / uRes.y, REF_HEIGHT);
	vec2 p = vUv * res;

	// video cropped to fill the screen, mirrored for the front camera
	vec2 videoUv = 0.5 + (vUv - 0.5) * uCover;
	if (uMirror > 0.5) videoUv.x = 1.0 - videoUv.x;
	vec3 col = texture(uVideo, videoUv).rgb;

	if (uSkeletonOn > 0.5) {
		vec4 bones = texture(uSkeleton, vUv);
		col = mix(col, bones.rgb, bones.a);
	}

	// Pinned strings.
	int n = min(int(uState.z + 0.5), MAX_STRINGS);
	for (int i = 0; i < n; i++) {
		vec4 s = uStrings[i];
		vec4 pluck = uPlucks[i];
		vec2 a = s.xy * res;
		vec2 b = s.zw * res;
		vec2 d = pinnedStringDist(p, a, b, pluck, uState.w);

		// after a pluck: full color and glow, then back to white
		float age = uState.w - pluck.x;
		float lit = (age >= 0.0 && age < PLUCK_DURATION * 2.0) ? exp(-age * 1.4) : 0.0;
		vec3 tint = mix(PINNED_COLOR, pluckColor(pluck.z), lit);

		float line = smoothstep(1.2 + lit, 0.2, d.x);
		float marks = smoothstep(1.0, 0.2, d.y) * 0.75;
		float glow = exp(-d.x * mix(0.5, 0.25, lit)) * mix(0.25, 1.1, lit);

		col += tint * (max(line, marks) + glow);

		// sparks from the plucked point: white with a hint of the pluck color
		vec2 along = normalize(b - a + 1e-6);
		vec2 nrm = vec2(-along.y, along.x);
		float sp = sparks(p, mix(a, b, pluck.y), nrm, pluck.w, age, pluck.x + float(i) * 13.7);
		col += mix(vec3(1.0, 0.97, 0.9), pluckColor(pluck.z), 0.3) * sp;
	}

	// The held string, on top of everything.
	if (uState.x > 0.5) {
		vec2 a = uLive.xy * res;
		vec2 b = uLive.zw * res;
		float d = liveStringDist(p, a, b, 5.0, uState.y);

		float core = smoothstep(1.8, 0.4, d);       // white core
		float glow = exp(-d * 0.35) * 0.9           // tight halo
		           + exp(-d * 0.06) * 0.35;         // wide halo

		col += LIVE_COLOR * glow + vec3(core);
		col += mix(vec3(1.0), LIVE_COLOR, 0.35) * liveSparks(p, a, b, uState.y);
	}

	fragColor = vec4(col, 1.0);
}
