const POSE_IMAGES = ['Images/1.jpg', 'Images/2.jpg', 'Images/3.jpg', 'Images/4.jpg'];
const MATCH_THRESHOLD = 80;
const HOLD_DURATION_MS = 800;
const MIN_KEYPOINT_SCORE = 0.3;

const SKELETON = [
  ['left_shoulder', 'right_shoulder'],
  ['left_shoulder', 'left_elbow'],
  ['left_elbow', 'left_wrist'],
  ['right_shoulder', 'right_elbow'],
  ['right_elbow', 'right_wrist'],
  ['left_shoulder', 'left_hip'],
  ['right_shoulder', 'right_hip'],
  ['left_hip', 'right_hip'],
  ['left_hip', 'left_knee'],
  ['left_knee', 'left_ankle'],
  ['right_hip', 'right_knee'],
  ['right_knee', 'right_ankle'],
];

const ANGLE_TRIPLETS = [
  ['left_shoulder', 'left_elbow', 'left_wrist'],
  ['right_shoulder', 'right_elbow', 'right_wrist'],
  ['left_hip', 'left_knee', 'left_ankle'],
  ['right_hip', 'right_knee', 'right_ankle'],
  ['left_shoulder', 'left_hip', 'left_knee'],
  ['right_shoulder', 'right_hip', 'right_knee'],
  ['left_elbow', 'left_shoulder', 'left_hip'],
  ['right_elbow', 'right_shoulder', 'right_hip'],
  ['left_shoulder', 'right_shoulder', 'right_elbow'],
  ['right_shoulder', 'left_shoulder', 'left_elbow'],
  ['left_hip', 'right_hip', 'right_knee'],
  ['right_hip', 'left_hip', 'left_knee'],
];

const RELATIVE_VECTORS = [
  ['left_shoulder', 'left_wrist'],
  ['right_shoulder', 'right_wrist'],
  ['left_hip', 'left_ankle'],
  ['right_hip', 'right_ankle'],
  ['left_shoulder', 'right_shoulder'],
  ['left_hip', 'right_hip'],
];

let detector = null;
let currentPoseIndex = 0;
let referencePoses = [];
let startTime = null;
let holdStartTime = null;
let animationId = null;

const loadingScreen = document.getElementById('loading-screen');
const gameScreen = document.getElementById('game-screen');
const resultScreen = document.getElementById('result-screen');
const referenceImage = document.getElementById('reference-image');
const referenceCanvas = document.getElementById('reference-canvas');
const referenceCtx = referenceCanvas.getContext('2d');
const webcam = document.getElementById('webcam');
const webcamCanvas = document.getElementById('webcam-canvas');
const webcamCtx = webcamCanvas.getContext('2d');
const progressBar = document.getElementById('progress-bar');
const matchPercent = document.getElementById('match-percent');
const poseCounter = document.getElementById('pose-counter');
const finalTime = document.getElementById('final-time');
const restartBtn = document.getElementById('restart-btn');

async function init() {
  try {
    await tf.ready();
    detector = await poseDetection.createDetector(
      poseDetection.SupportedModels.MoveNet,
      { modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING }
    );

    await setupWebcam();
    referencePoses = await loadReferencePoses();
    startGame();
  } catch (error) {
    loadingScreen.innerHTML = `<p style="color:#fc8181">오류: ${error.message}<br>웹캠 권한을 허용했는지 확인해주세요.</p>`;
    console.error(error);
  }
}

async function setupWebcam() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: 640, height: 480, facingMode: 'user' },
    audio: false,
  });
  webcam.srcObject = stream;
  await webcam.play();
}

async function loadReferencePoses() {
  const poses = [];
  for (const src of POSE_IMAGES) {
    const img = await loadImage(src);
    const detected = await detector.estimatePoses(img);
    if (detected.length === 0) {
      console.warn(`포즈를 감지하지 못했습니다: ${src}`);
      poses.push(null);
    } else {
      poses.push(detected[0]);
    }
  }
  return poses;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function startGame() {
  currentPoseIndex = 0;
  startTime = Date.now();
  holdStartTime = null;

  loadingScreen.classList.add('hidden');
  gameScreen.classList.remove('hidden');
  resultScreen.classList.add('hidden');

  showCurrentPose();
  detectLoop();
}

function showCurrentPose() {
  referenceImage.src = POSE_IMAGES[currentPoseIndex];
  poseCounter.textContent = `포즈 ${currentPoseIndex + 1} / ${POSE_IMAGES.length}`;

  referenceImage.onload = () => {
    resizeCanvas(referenceCanvas, referenceImage);
    drawPose(referenceCtx, referencePoses[currentPoseIndex], referenceCanvas.width, referenceCanvas.height);
  };
}

function resizeCanvas(canvas, source) {
  canvas.width = source.videoWidth || source.naturalWidth || source.clientWidth;
  canvas.height = source.videoHeight || source.naturalHeight || source.clientHeight;
}

async function detectLoop() {
  if (!detector) return;

  resizeCanvas(webcamCanvas, webcam);

  const poses = await detector.estimatePoses(webcam);
  const userPose = poses.length > 0 ? poses[0] : null;
  const refPose = referencePoses[currentPoseIndex];

  webcamCtx.clearRect(0, 0, webcamCanvas.width, webcamCanvas.height);
  if (userPose) {
    drawPose(webcamCtx, userPose, webcamCanvas.width, webcamCanvas.height);
  }

  let similarity = 0;
  if (userPose && refPose) {
    similarity = calculatePoseSimilarity(userPose, refPose);
  }

  updateProgress(similarity);

  if (similarity >= MATCH_THRESHOLD) {
    if (!holdStartTime) {
      holdStartTime = Date.now();
    } else if (Date.now() - holdStartTime >= HOLD_DURATION_MS) {
      advancePose();
      holdStartTime = null;
    }
  } else {
    holdStartTime = null;
  }

  animationId = requestAnimationFrame(detectLoop);
}

function advancePose() {
  currentPoseIndex++;

  if (currentPoseIndex >= POSE_IMAGES.length) {
    finishGame();
    return;
  }

  showCurrentPose();
  updateProgress(0);
}

function finishGame() {
  cancelAnimationFrame(animationId);

  const elapsed = Date.now() - startTime;
  finalTime.textContent = formatTime(elapsed);

  gameScreen.classList.add('hidden');
  resultScreen.classList.remove('hidden');
}

function formatTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  const centisec = Math.floor((ms % 1000) / 10);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(centisec).padStart(2, '0')}`;
}

function updateProgress(similarity) {
  const percent = Math.round(similarity);
  progressBar.style.width = `${percent}%`;
  matchPercent.textContent = `일치도: ${percent}%`;

  const isHigh = percent >= MATCH_THRESHOLD;
  progressBar.classList.toggle('high', isHigh);
  matchPercent.classList.toggle('high', isHigh);
}

function getKeypoint(keypoints, name) {
  return keypoints.find((kp) => kp.name === name);
}

function getAngle(a, b, c) {
  const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let angle = Math.abs((radians * 180) / Math.PI);
  if (angle > 180) angle = 360 - angle;
  return angle;
}

function getTorsoLength(keypoints) {
  const leftShoulder = getKeypoint(keypoints, 'left_shoulder');
  const rightShoulder = getKeypoint(keypoints, 'right_shoulder');
  const leftHip = getKeypoint(keypoints, 'left_hip');
  const rightHip = getKeypoint(keypoints, 'right_hip');

  if (!leftShoulder || !rightShoulder || !leftHip || !rightHip) return 1;

  const shoulderMid = {
    x: (leftShoulder.x + rightShoulder.x) / 2,
    y: (leftShoulder.y + rightShoulder.y) / 2,
  };
  const hipMid = {
    x: (leftHip.x + rightHip.x) / 2,
    y: (leftHip.y + rightHip.y) / 2,
  };

  return Math.hypot(shoulderMid.x - hipMid.x, shoulderMid.y - hipMid.y) || 1;
}

function mirrorPose(pose) {
  const swap = {
    left_shoulder: 'right_shoulder',
    right_shoulder: 'left_shoulder',
    left_elbow: 'right_elbow',
    right_elbow: 'left_elbow',
    left_wrist: 'right_wrist',
    right_wrist: 'left_wrist',
    left_hip: 'right_hip',
    right_hip: 'left_hip',
    left_knee: 'right_knee',
    right_knee: 'left_knee',
    left_ankle: 'right_ankle',
    right_ankle: 'left_ankle',
    left_eye: 'right_eye',
    right_eye: 'left_eye',
    left_ear: 'right_ear',
    right_ear: 'left_ear',
  };

  const mirrored = pose.keypoints.map((kp) => {
    const newName = swap[kp.name] || kp.name;
    return { ...kp, name: newName };
  });

  return { keypoints: mirrored };
}

function calculatePoseSimilarity(pose1, pose2) {
  const direct = scorePoses(pose1, pose2);
  const mirrored = scorePoses(mirrorPose(pose1), pose2);
  return Math.max(direct, mirrored) * 100;
}

function scorePoses(pose1, pose2) {
  const kp1 = pose1.keypoints;
  const kp2 = pose2.keypoints;
  let total = 0;
  let count = 0;

  for (const [a, b, c] of ANGLE_TRIPLETS) {
    const p1a = getKeypoint(kp1, a);
    const p1b = getKeypoint(kp1, b);
    const p1c = getKeypoint(kp1, c);
    const p2a = getKeypoint(kp2, a);
    const p2b = getKeypoint(kp2, b);
    const p2c = getKeypoint(kp2, c);

    if (
      isVisible(p1a) && isVisible(p1b) && isVisible(p1c) &&
      isVisible(p2a) && isVisible(p2b) && isVisible(p2c)
    ) {
      const angle1 = getAngle(p1a, p1b, p1c);
      const angle2 = getAngle(p2a, p2b, p2c);
      const diff = Math.abs(angle1 - angle2);
      total += Math.max(0, 1 - diff / 50);
      count++;
    }
  }

  const torso1 = getTorsoLength(kp1);
  const torso2 = getTorsoLength(kp2);

  for (const [from, to] of RELATIVE_VECTORS) {
    const p1from = getKeypoint(kp1, from);
    const p1to = getKeypoint(kp1, to);
    const p2from = getKeypoint(kp2, from);
    const p2to = getKeypoint(kp2, to);

    if (isVisible(p1from) && isVisible(p1to) && isVisible(p2from) && isVisible(p2to)) {
      const v1x = (p1to.x - p1from.x) / torso1;
      const v1y = (p1to.y - p1from.y) / torso1;
      const v2x = (p2to.x - p2from.x) / torso2;
      const v2y = (p2to.y - p2from.y) / torso2;

      const mag1 = Math.hypot(v1x, v1y) || 1;
      const mag2 = Math.hypot(v2x, v2y) || 1;

      const dot = (v1x / mag1) * (v2x / mag2) + (v1y / mag1) * (v2y / mag2);
      total += (dot + 1) / 2;
      count++;
    }
  }

  return count > 0 ? total / count : 0;
}

function isVisible(kp) {
  return kp && kp.score >= MIN_KEYPOINT_SCORE;
}

function drawPose(ctx, pose, width, height) {
  if (!pose) return;

  const keypoints = pose.keypoints;

  ctx.strokeStyle = '#00ff88';
  ctx.lineWidth = 3;
  ctx.fillStyle = '#ff6b6b';

  for (const [from, to] of SKELETON) {
    const kpFrom = getKeypoint(keypoints, from);
    const kpTo = getKeypoint(keypoints, to);
    if (isVisible(kpFrom) && isVisible(kpTo)) {
      ctx.beginPath();
      ctx.moveTo(kpFrom.x, kpFrom.y);
      ctx.lineTo(kpTo.x, kpTo.y);
      ctx.stroke();
    }
  }

  for (const kp of keypoints) {
    if (isVisible(kp)) {
      ctx.beginPath();
      ctx.arc(kp.x, kp.y, 5, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}

restartBtn.addEventListener('click', () => {
  resultScreen.classList.add('hidden');
  startGame();
});

init();
