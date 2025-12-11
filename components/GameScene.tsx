import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { audioController } from '../utils/audio';
import { createEmojiTexture, fruitMaterials } from '../utils/textures';
import { GameState, FruitEntity, ParticleEntity, HandPosition, FruitType } from '../types';

interface GameSceneProps {
  onScoreUpdate: (score: number) => void;
  onGameOver: (finalScore: number) => void;
  gameState: GameState;
  setGameState: (state: GameState) => void;
}

const PARTICLE_LIFE_DECAY = 0.02;
const GRAVITY = -0.0025; // Even lower gravity for slower motion
const BLADE_TRAIL_LENGTH = 15;

const GameScene: React.FC<GameSceneProps> = ({ onScoreUpdate, onGameOver, gameState, setGameState }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasOverlayRef = useRef<HTMLCanvasElement>(null);
  
  // Three.js Refs
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const bladeLineRef = useRef<THREE.Line | null>(null);
  
  // Game State Refs (Mutable for performance)
  const fruitsRef = useRef<FruitEntity[]>([]);
  const particlesRef = useRef<ParticleEntity[]>([]);
  const bladePositionsRef = useRef<THREE.Vector3[]>([]);
  const scoreRef = useRef(0);
  const lastSpawnTimeRef = useRef(0);
  const earthRef = useRef<THREE.Mesh | null>(null);
  const handLandmarkerRef = useRef<HandLandmarker | null>(null);
  const requestRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);

  const [loading, setLoading] = useState(true);
  const [cameraPermission, setCameraPermission] = useState(false);

  // Initialize MediaPipe
  useEffect(() => {
    const initMediaPipe = async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0/wasm"
        );
        // Using the same model asset but enabling GPU delegate is key.
        // We ensure low latency by managing the inference loop tightly.
        handLandmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
            delegate: "GPU"
          },
          runningMode: "VIDEO",
          numHands: 1,
          minHandDetectionConfidence: 0.3, // Lower threshold slightly to improve tracking speed/recall
          minHandPresenceConfidence: 0.3,
          minTrackingConfidence: 0.3
        });
        setLoading(false);
      } catch (err) {
        console.error("Failed to init MediaPipe", err);
      }
    };
    initMediaPipe();
  }, []);

  // Initialize Three.js
  useEffect(() => {
    if (!containerRef.current) return;

    const width = containerRef.current.clientWidth;
    const height = containerRef.current.clientHeight;

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    
    // Camera setup - looking at Z=0 plane
    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 100);
    camera.position.z = 10;
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // Cap pixel ratio for performance
    containerRef.current.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(5, 10, 7);
    scene.add(dirLight);

    // Blade Trail
    const bladeGeometry = new THREE.BufferGeometry();
    const bladeMaterial = new THREE.LineBasicMaterial({ 
      color: 0x00ffff, 
      linewidth: 5,
      opacity: 0.8,
      transparent: true,
      blending: THREE.AdditiveBlending
    });
    // Pre-fill positions
    const positions = new Float32Array(BLADE_TRAIL_LENGTH * 3);
    bladeGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const bladeLine = new THREE.Line(bladeGeometry, bladeMaterial);
    bladeLine.frustumCulled = false;
    scene.add(bladeLine);
    bladeLineRef.current = bladeLine;
    
    // Earth (Start Button)
    const earthGeometry = new THREE.SphereGeometry(1.5, 32, 32);
    const earth = new THREE.Mesh(earthGeometry, fruitMaterials.earth);
    earth.position.set(0, 0, 0);
    scene.add(earth);
    earthRef.current = earth;

    // Handle Resize
    const handleResize = () => {
      if (!containerRef.current || !cameraRef.current || !rendererRef.current) return;
      const w = containerRef.current.clientWidth;
      const h = containerRef.current.clientHeight;
      cameraRef.current.aspect = w / h;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (rendererRef.current && containerRef.current) {
        containerRef.current.removeChild(rendererRef.current.domElement);
      }
      rendererRef.current?.dispose();
    };
  }, []);

  // Webcam Setup
  useEffect(() => {
    const startWebcam = async () => {
      if (!videoRef.current) return;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
          video: { 
            width: { ideal: 640 }, 
            height: { ideal: 480 }, 
            facingMode: 'user',
            frameRate: { ideal: 60 } 
          } 
        });
        videoRef.current.srcObject = stream;
        videoRef.current.addEventListener('loadeddata', () => {
          setCameraPermission(true);
        });
      } catch (err) {
        console.error("Camera access denied", err);
      }
    };
    startWebcam();
  }, []);

  // Helper: Spawn Fruit
  const spawnFruit = useCallback(() => {
    if (!sceneRef.current) return;

    const types: FruitType[] = ['watermelon', 'watermelon', 'watermelon', 'poop', 'bomb'];
    const type = types[Math.floor(Math.random() * types.length)];
    
    const sprite = new THREE.Sprite(fruitMaterials[type]);
    const radius = 0.8;
    sprite.scale.set(radius * 2, radius * 2, 1);

    // Random Start Position (bottom of view)
    const startX = (Math.random() - 0.5) * 8; // Between -4 and 4
    const startY = -6; // Below camera view
    sprite.position.set(startX, startY, 0);

    // Initial Velocity (Slower physics)
    // Reduce horizontal spread speed slightly
    const velX = (Math.random() - 0.5) * 0.06 - (startX * 0.008); 
    // Reduce vertical speed to match lower gravity (approx 0.18 - 0.23)
    const velY = 0.18 + Math.random() * 0.05;

    sceneRef.current.add(sprite);

    fruitsRef.current.push({
      id: Math.random().toString(36),
      type,
      mesh: sprite,
      velocity: new THREE.Vector3(velX, velY, 0),
      angularVelocity: new THREE.Vector3(0, 0, (Math.random() - 0.5) * 0.15),
      radius,
      sliced: false
    });
  }, []);

  // Helper: Create Particles (Explosion/Slice)
  const createParticles = useCallback((position: THREE.Vector3, color: number, count: number) => {
    if (!sceneRef.current) return;
    const geo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const mat = new THREE.MeshBasicMaterial({ color });

    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(position);
      // Random spread
      mesh.position.x += (Math.random() - 0.5) * 0.5;
      mesh.position.y += (Math.random() - 0.5) * 0.5;
      
      sceneRef.current.add(mesh);
      particlesRef.current.push({
        id: Math.random().toString(),
        mesh,
        velocity: new THREE.Vector3((Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.15),
        life: 1.0
      });
    }
  }, []);

  // Main Game Loop
  const animate = useCallback((time: number) => {
    if (!sceneRef.current || !cameraRef.current || !rendererRef.current) return;

    // 1. Detect Hand
    // Optimization: Only run detection if the video frame has updated
    if (handLandmarkerRef.current && videoRef.current && videoRef.current.readyState >= 2) {
      if (videoRef.current.currentTime !== lastVideoTimeRef.current) {
        lastVideoTimeRef.current = videoRef.current.currentTime;
        
        const detection = handLandmarkerRef.current.detectForVideo(videoRef.current, performance.now());
        
        // Draw Skeleton on 2D canvas
        const ctx = canvasOverlayRef.current?.getContext('2d');
        if (ctx && canvasOverlayRef.current && videoRef.current) {
          ctx.clearRect(0, 0, canvasOverlayRef.current.width, canvasOverlayRef.current.height);
          
          if (detection.landmarks.length > 0) {
            const landmarks = detection.landmarks[0];
            
            // Draw connecting lines
            ctx.strokeStyle = '#00ffff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            
            // Map normalized coords to canvas coords
            const toX = (v: number) => (1 - v) * canvasOverlayRef.current!.width; // Mirror X
            const toY = (v: number) => v * canvasOverlayRef.current!.height;

            // Index Finger (5, 6, 7, 8)
            ctx.moveTo(toX(landmarks[5].x), toY(landmarks[5].y));
            ctx.lineTo(toX(landmarks[6].x), toY(landmarks[6].y));
            ctx.lineTo(toX(landmarks[7].x), toY(landmarks[7].y));
            ctx.lineTo(toX(landmarks[8].x), toY(landmarks[8].y));
            ctx.stroke();

            // Get Index Finger Tip (8) for 3D interactions
            const tip = landmarks[8];
            
            // Convert to 3D World Coords
            const ndcX = (1 - tip.x) * 2 - 1; 
            const ndcY = -(tip.y * 2 - 1); // Invert Y for 3D

            const vector = new THREE.Vector3(ndcX, ndcY, 0.5);
            vector.unproject(cameraRef.current);
            const dir = vector.sub(cameraRef.current.position).normalize();
            const distance = -cameraRef.current.position.z / dir.z; // Project to Z=0 plane
            const pos = cameraRef.current.position.clone().add(dir.multiplyScalar(distance));

            // Update Blade Trail
            bladePositionsRef.current.unshift(pos);
            if (bladePositionsRef.current.length > BLADE_TRAIL_LENGTH) {
              bladePositionsRef.current.pop();
            }
          } else {
             // No hand detected in this new frame
             if (bladePositionsRef.current.length > 0) bladePositionsRef.current.pop();
          }
        }
      }
    } else {
        // No video ready
        if (bladePositionsRef.current.length > 0) bladePositionsRef.current.pop();
    }

    // Update Blade Mesh (Always update mesh based on current buffer, even if no new data)
    if (bladeLineRef.current) {
      const positions = bladeLineRef.current.geometry.attributes.position.array as Float32Array;
      const pts = bladePositionsRef.current;
      for (let i = 0; i < BLADE_TRAIL_LENGTH; i++) {
        if (i < pts.length) {
          positions[i * 3] = pts[i].x;
          positions[i * 3 + 1] = pts[i].y;
          positions[i * 3 + 2] = pts[i].z;
        } else {
          // Collapse tail to last known point or hide
          const last = pts.length > 0 ? pts[pts.length - 1] : new THREE.Vector3(0,-100,0);
          positions[i * 3] = last.x;
          positions[i * 3 + 1] = last.y;
          positions[i * 3 + 2] = last.z;
        }
      }
      bladeLineRef.current.geometry.attributes.position.needsUpdate = true;
    }

    const cutterPos = bladePositionsRef.current.length > 0 ? bladePositionsRef.current[0] : null;

    // --- LOGIC: MENU MODE ---
    if (gameState === 'MENU') {
        if (earthRef.current) {
            earthRef.current.visible = true;
            earthRef.current.rotation.y += 0.01;
            earthRef.current.rotation.x += 0.005;

            // Check cut on Earth
            if (cutterPos) {
                const dist = cutterPos.distanceTo(earthRef.current.position);
                if (dist < 1.5) {
                    audioController.resume(); // Ensure audio context is unlocked
                    audioController.playStart();
                    setGameState('PLAYING');
                    scoreRef.current = 0;
                    onScoreUpdate(0);
                    // Clear existing
                    fruitsRef.current.forEach(f => sceneRef.current?.remove(f.mesh));
                    fruitsRef.current = [];
                    earthRef.current.visible = false;
                }
            }
        }
    } else {
        if (earthRef.current) earthRef.current.visible = false;
    }

    // --- LOGIC: PLAYING MODE ---
    if (gameState === 'PLAYING') {
        // Spawn Fruits
        if (time - lastSpawnTimeRef.current > 1200) { // Slower spawn rate (1.2s)
            spawnFruit();
            lastSpawnTimeRef.current = time;
        }

        // Update Fruits
        for (let i = fruitsRef.current.length - 1; i >= 0; i--) {
            const fruit = fruitsRef.current[i];
            
            // Physics
            fruit.velocity.y += GRAVITY;
            fruit.mesh.position.add(fruit.velocity);
            
            // Remove if off screen
            if (fruit.mesh.position.y < -10) {
                sceneRef.current.remove(fruit.mesh);
                fruitsRef.current.splice(i, 1);
                continue;
            }

            // Collision with Blade
            if (!fruit.sliced && cutterPos) {
                const dist = cutterPos.distanceTo(fruit.mesh.position);
                if (dist < fruit.radius) {
                    // HIT!
                    fruit.sliced = true;
                    sceneRef.current.remove(fruit.mesh);
                    fruitsRef.current.splice(i, 1);

                    if (fruit.type === 'bomb') {
                        audioController.playBoom();
                        createParticles(fruit.mesh.position, 0x000000, 20);
                        setGameState('GAME_OVER');
                        onGameOver(scoreRef.current);
                    } else if (fruit.type === 'poop') {
                         audioController.playSplat();
                         createParticles(fruit.mesh.position, 0x8B4513, 10);
                         // Don't end game, maybe reduce score?
                         scoreRef.current = Math.max(0, scoreRef.current - 5);
                         onScoreUpdate(scoreRef.current);
                    } else {
                        // Watermelon
                        audioController.playSlice();
                        createParticles(fruit.mesh.position, 0xff0000, 10); // Red guts
                        createParticles(fruit.mesh.position, 0x00ff00, 5);  // Green rind
                        scoreRef.current += 10;
                        onScoreUpdate(scoreRef.current);
                    }
                }
            }
        }
    }

    // Update Particles
    for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const p = particlesRef.current[i];
        p.life -= PARTICLE_LIFE_DECAY;
        p.velocity.y += GRAVITY;
        p.mesh.position.add(p.velocity);
        
        // Scale down
        p.mesh.scale.setScalar(p.life);

        if (p.life <= 0) {
            sceneRef.current.remove(p.mesh);
            particlesRef.current.splice(i, 1);
        }
    }

    rendererRef.current.render(sceneRef.current, cameraRef.current);
    requestRef.current = requestAnimationFrame(animate);

  }, [gameState, setGameState, onScoreUpdate, onGameOver, spawnFruit, createParticles]);

  useEffect(() => {
    requestRef.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(requestRef.current);
  }, [animate]);

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* 3D Game Layer */}
      <div ref={containerRef} className="absolute inset-0 z-10" />

      {/* Loading Screen */}
      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-black z-50">
          <div className="text-white text-xl animate-pulse">Loading AI Models...</div>
        </div>
      )}

      {/* Webcam Feed (Bottom Right) */}
      <div className="absolute bottom-4 right-4 w-48 h-36 bg-gray-900 rounded-lg overflow-hidden border-2 border-white/20 z-20 shadow-lg">
        <video 
            ref={videoRef} 
            className="absolute inset-0 w-full h-full object-cover transform -scale-x-100" // Mirror video
            autoPlay 
            muted 
            playsInline 
        />
        <canvas 
            ref={canvasOverlayRef} 
            width={192} 
            height={144} 
            className="absolute inset-0 w-full h-full transform -scale-x-100" 
        />
        {!cameraPermission && !loading && (
             <div className="absolute inset-0 flex items-center justify-center text-xs text-white text-center p-2 bg-black/80">
                Please allow camera access
             </div>
        )}
      </div>
      
      {/* Info overlay */}
      <div className="absolute bottom-4 left-4 text-white/50 text-xs z-20 pointer-events-none">
        <p>Show your hand to the camera.</p>
        <p>Use your index finger to slice.</p>
      </div>
    </div>
  );
};

export default GameScene;