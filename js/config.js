// =====================================================================
//  DEV LIFE — tuning constants
//  Every gameplay number lives here so it can be tweaked in one place.
// =====================================================================

export const CONFIG = {
  character: {
    // Generated with Ara 3D Gen (MIT) from MakeHuman CC0 data; see
    // public/models/CREDITS.md and tools/character/ for how to rebuild it.
    url: './public/models/dev-engineer.glb',
    // Exported facing +Z (Ara convention, and verified in-browser). Movement
    // code uses "facing yaw = atan2(dir.x, dir.z)" = +Z forward, so no
    // correction is needed. For a -Z model set this to Math.PI.
    modelYawOffset: 0,
    // Collision capsule (seen from above it's a circle).
    radius: 0.3,
    height: 1.85,
    // Clip names inside the GLB. Only idle/walk/run are required; the rest
    // enable jumping, sitting, talking etc. when present.
    clips: {
      idle: 'Idle',
      walk: 'Walk',
      run: 'Run',
      jumpStart: 'Jump start',
      jumpAir: 'Jump (in air)',
      jumpLand: 'Jump land',
      sitDown: 'Sit down (chair)',
      sitIdle: 'Sit idle (chair)',
      standUp: 'Stand up (chair)',
      talk: 'Talk with gestures',
      wave: 'Wave',
      phone: 'Phone call',
      lookAround: 'Look around',
    },
    required: ['idle', 'walk', 'run'],
    // The sit-down clip moves the hips this far back (m): stand this far in
    // front of a seat before sitting. Measured from the clip.
    sitBackOffset: 0.58,
    seatHeight: 0.47,     // seat top height the sit clips are authored for
    callPoseAt: 0.6,      // fraction into "Phone call" whose arm pose is held while walking on a call
  },

  movement: {
    // Speeds are matched to the clips' stride length (see `naturalSpeed`
    // below) so the feet don't slide.
    walkSpeed: 2.4,       // m/s
    runSpeed: 5.0,        // m/s
    acceleration: 9,      // exponential rate towards target velocity
    deceleration: 11,     // exponential rate when keys are released
    airControl: 0.25,     // fraction of ground acceleration available mid-air
    rotationSmoothing: 11,
    // When the requested direction is behind the character it slows down
    // while it turns, instead of sliding backwards ("moonwalking").
    minTurnSpeedFactor: 0.25,
    gravity: 20,          // m/s²
    jumpVelocity: 5.4,    // m/s → apex ≈ 0.73 m
    coyoteTime: 0.1,      // s you can still jump after walking off an edge
    jumpBuffer: 0.12,     // s a Space press is remembered before landing
    stepHeight: 0.3,      // m of ledge you walk up without jumping
  },

  animation: {
    fade: 0.25,           // default cross-fade (s)
    fadeToIdle: 0.3,
    fadeToJump: 0.12,
    fadeLand: 0.2,
    // Ground speed (m/s) at which each clip plays with timeScale = 1, i.e. the
    // speed at which the planted shoe stays still on the ground. Measured
    // in-browser by tracking the skinned outsole vertices in ground contact
    // (Walk: 1.07 s CMU mocap cycle, Run: 0.73 s cycle).
    // Playback rate = actualSpeed / naturalSpeed: walk ~1.25x, run ~1.26x.
    naturalSpeed: { walk: 1.92, run: 3.97 },
    // Seconds into "Jump start" where the crouch bottoms out and the push-off
    // begins (hips lowest at 0.2 s). Starting there keeps take-off instant.
    jumpStartOffset: 0.2,
    idleFidgetAfter: 9,   // s of standing still before he looks around
    minTimeScale: 0.6,
    maxTimeScale: 1.5,
  },

  camera: {
    fov: 55,
    distance: 4.2,
    minDistance: 2.2,
    maxDistance: 8,
    pivotHeight: 1.5,     // look at upper torso / head
    seatedPivotHeight: 1.15,
    minPitch: -0.45,      // rad (looking up)
    maxPitch: 1.15,       // rad (looking down)
    startPitch: 0.22,
    sensitivity: 0.0024,  // rad per pixel
    defaultMode: 'follow', // 'follow' = camera stays behind the player; 'free' = mouse turns the view (V toggles)
    followTurnRate: 2.6,  // how quickly follow mode swings round behind him
    followMaxTurn: 1.5,   // rad/s cap: holding W+A / A turns at most this fast
    mouseLookWithoutClick: true, // free mode: move the mouse to look around; click = pointer lock
    followSharpness: 14,  // horizontal pivot follow rate
    verticalSharpness: 7, // vertical pivot follow rate (soaks up jumps)
    collisionPadding: 0.3,
    minCollisionDistance: 0.9,
  },

  interaction: {
    range: 1.4,           // m from a seat's standing spot to show the prompt
    alignTime: 0.35,      // s to step onto the standing spot before sitting
    deskSlide: 0.78,      // m the chair slides in once seated (standing spot clears the desk edge)
    slideTime: 0.8,
    waveDuration: 3.2,    // s (two wave cycles)
  },

  world: {
    halfSize: 92,         // playable area is ±halfSize metres
  },

  render: {
    maxPixelRatio: 2,
    shadowMapSize: 2048,
    shadowRange: 28,      // half-size of the sun's shadow box around the player
  },
};
