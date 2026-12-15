import * as THREE from 'three';
import { campusTwinBuilding, roomTypes } from '../data/campusTwinData.js';

/**
 * Creates and manages the 3D Digital Twin scene for Campus Twin Studio.
 */
export function createCampusTwin3D(canvas, options = {}) {
  const {
    onRoomSelect = () => {},
    onCameraRotate = () => {},
  } = options;

  let width = canvas.clientWidth || 800;
  let height = canvas.clientHeight || 600;

  // Scene & Renderer
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf6f5f0); // Elegant off-white architectural background

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Camera setup
  const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 500);
  const orthoCamera = new THREE.OrthographicCamera(
    -35, 35,
    35 * (height / width), -35 * (height / width),
    0.1, 500
  );

  let activeCamera = camera;
  let viewMode = '3d'; // '3d' | 'plan' | 'walk'

  // Spherical orbit parameters
  let target = new THREE.Vector3(0, 7, 0);
  let desiredTarget = new THREE.Vector3(0, 7, 0);
  let theta = Math.PI * 0.25; // 45 deg angle
  let phi = Math.PI * 0.32;  // ~58 deg elevation
  let radius = 75;

  let desiredTheta = theta;
  let desiredPhi = phi;
  let desiredRadius = radius;

  // State
  let currentLevel = 2; // Floor 2 by default as in screenshot
  let selectedRoomId = null;
  let highlightedRoomId = null;
  let activeRoute = null;
  let userOriginId = 'g-reception';

  // Raycasting
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pickableMeshes = [];
  const roomMeshesById = new Map();

  // Root group for all building geometry
  const buildingGroup = new THREE.Group();
  scene.add(buildingGroup);

  // Lighting
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.95);
  scene.add(ambientLight);

  const dirLight = new THREE.DirectionalLight(0xfffbf0, 1.25);
  dirLight.position.set(40, 70, 30);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  dirLight.shadow.camera.near = 10;
  dirLight.shadow.camera.far = 160;
  dirLight.shadow.camera.left = -45;
  dirLight.shadow.camera.right = 45;
  dirLight.shadow.camera.top = 45;
  dirLight.shadow.camera.bottom = -45;
  dirLight.shadow.bias = -0.0004;
  scene.add(dirLight);

  const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.45);
  fillLight.position.set(-35, 40, -30);
  scene.add(fillLight);

  // Ground plane grid
  const gridHelper = new THREE.GridHelper(100, 50, 0xd4d0c5, 0xe8e5dc);
  gridHelper.position.y = -0.05;
  scene.add(gridHelper);

  // Building floor groups
  const floorGroups = new Map();
  const floorSpacing = campusTwinBuilding.floorSpacing;

  // Build the floors
  buildBuildingGeometry();

  // Route path group
  const routeGroup = new THREE.Group();
  scene.add(routeGroup);

  // Marker / Pin group
  const markerGroup = new THREE.Group();
  scene.add(markerGroup);

  function buildBuildingGeometry() {
    const { width: bW, depth: bD } = campusTwinBuilding.footprint;

    campusTwinBuilding.floors.forEach((floor) => {
      const fGroup = new THREE.Group();
      fGroup.userData = { level: floor.level };
      const baseY = floor.level * floorSpacing;
      fGroup.position.y = baseY;

      // Slab mesh (floor plate)
      const slabGeo = new THREE.BoxGeometry(bW, 0.45, bD);
      const slabMat = new THREE.MeshStandardMaterial({
        color: 0xf3f1eb,
        roughness: 0.85,
        metalness: 0.05,
      });
      const slab = new THREE.Mesh(slabGeo, slabMat);
      slab.position.y = 0;
      slab.receiveShadow = true;
      slab.castShadow = true;
      fGroup.add(slab);

      // Floor slab edge wireframe
      const edges = new THREE.EdgesGeometry(slabGeo);
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({ color: 0x9ca3af, transparent: true, opacity: 0.5 })
      );
      slab.add(line);

      // Rooms on this floor
      floor.rooms.forEach((room) => {
        const typeInfo = roomTypes[room.type] || roomTypes.other;
        const roomColor = new THREE.Color(typeInfo.color);

        // Room floor area tile
        const roomTileGeo = new THREE.BoxGeometry(room.w - 0.2, 0.1, room.d - 0.2);
        const roomTileMat = new THREE.MeshStandardMaterial({
          color: roomColor,
          roughness: 0.6,
          metalness: 0.1,
          transparent: true,
          opacity: 0.85,
        });
        const tile = new THREE.Mesh(roomTileGeo, roomTileMat);
        tile.position.set(room.x, 0.28, room.z);
        tile.receiveShadow = true;
        tile.userData = { roomId: room.id, room, level: floor.level, kind: 'room-tile' };
        fGroup.add(tile);
        pickableMeshes.push(tile);
        roomMeshesById.set(room.id, tile);

        // Room perimeter walls outline
        const wallH = 1.4;
        const wallGeo = new THREE.BoxGeometry(room.w, wallH, room.d);
        const wallEdges = new THREE.EdgesGeometry(wallGeo);
        const wallOutline = new THREE.LineSegments(
          wallEdges,
          new THREE.LineBasicMaterial({ color: 0x1f2937, transparent: true, opacity: 0.35 })
        );
        wallOutline.position.set(room.x, wallH / 2 + 0.25, room.z);
        fGroup.add(wallOutline);

        // Interior furnishings per room type for wow factor!
        addRoomFurniture(fGroup, room, room.x, room.z);
      });

      floorGroups.set(floor.level, fGroup);
      buildingGroup.add(fGroup);
    });
  }

  function addRoomFurniture(group, room, cx, cz) {
    if (room.type === 'workspace') {
      // Laboratory desks with computers
      const deskMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
      const monitorMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.3 });

      const rows = 2;
      const cols = Math.max(2, Math.floor(room.w / 4));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const dx = cx - room.w / 3 + (c * (room.w / 2.5));
          const dz = cz - room.d / 3 + (r * (room.d / 2.2));

          const desk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 1.0), deskMat);
          desk.position.set(dx, 0.6, dz);
          desk.castShadow = true;
          group.add(desk);

          const monitor = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.1), monitorMat);
          monitor.position.set(dx, 1.1, dz - 0.2);
          group.add(monitor);
        }
      }
    } else if (room.type === 'meeting' || room.type === 'lounge') {
      // Conference / Meeting Table
      const tableMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4 });
      const table = new THREE.Mesh(
        new THREE.CylinderGeometry(room.w * 0.22, room.w * 0.22, 0.75, 16),
        tableMat
      );
      table.position.set(cx, 0.65, cz);
      table.castShadow = true;
      group.add(table);

      // Display screen on wall
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 1.6, 0.15),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x38bdf8, emissiveIntensity: 0.4 })
      );
      screen.position.set(cx, 1.7, cz - room.d / 2 + 0.3);
      group.add(screen);
    } else if (room.type === 'reception') {
      // Curved Reception Desk
      const desk = new THREE.Mesh(
        new THREE.BoxGeometry(room.w * 0.6, 1.0, 1.4),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
      );
      desk.position.set(cx, 0.75, cz - 1.2);
      desk.castShadow = true;
      group.add(desk);
    } else if (room.type === 'cafeteria') {
      // Cafeteria round tables
      const tMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5 });
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          const t = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.7, 12), tMat);
          t.position.set(cx + i * 4, 0.6, cz + j * 3);
          t.castShadow = true;
          group.add(t);
        }
      }
    }
  }

  // Update visual appearance based on selected level & room
  function updateVisuals() {
    floorGroups.forEach((fGroup, lvl) => {
      const isSelectedLevel = lvl === currentLevel;
      fGroup.traverse((child) => {
        if (child.isMesh && child.userData.kind === 'room-tile') {
          const isRoomSelected = child.userData.roomId === selectedRoomId;
          const isRoomHighlighted = child.userData.roomId === highlightedRoomId;

          if (isRoomSelected) {
            child.material.color.set(0x818cf8);
            child.material.emissive.set(0x4338ca);
            child.material.emissiveIntensity = 0.55;
            child.material.opacity = 1.0;
            child.scale.set(1.04, 2.0, 1.04);
          } else if (isRoomHighlighted) {
            child.material.color.set(0x60a5fa);
            child.material.emissive.set(0x2563eb);
            child.material.emissiveIntensity = 0.4;
            child.material.opacity = 0.95;
            child.scale.set(1.02, 1.4, 1.02);
          } else {
            const baseColor = new THREE.Color(
              roomTypes[child.userData.room.type]?.color || '#94a3b8'
            );
            child.material.color.copy(baseColor);
            child.material.emissive.set(0x000000);
            child.material.emissiveIntensity = 0;
            child.material.opacity = isSelectedLevel ? 0.85 : 0.22;
            child.scale.set(1, 1, 1);
          }
        } else if (child.isMesh && child.material) {
          // Other meshes (slabs, furniture)
          if (!isSelectedLevel) {
            child.material.transparent = true;
            child.material.opacity = 0.28;
          } else {
            child.material.transparent = false;
            child.material.opacity = 1.0;
          }
        }
      });
    });

    updateMarkers();
    updateRouteMesh();
  }

  function updateMarkers() {
    // Clear old markers
    while (markerGroup.children.length > 0) {
      markerGroup.remove(markerGroup.children[0]);
    }

    // "You are here" pin
    const originTile = roomMeshesById.get(userOriginId);
    if (originTile) {
      const originWorldPos = new THREE.Vector3();
      originTile.getWorldPosition(originWorldPos);

      // Create glowing beacon
      const beaconGeo = new THREE.CylinderGeometry(0.8, 0.8, 0.15, 24);
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.copy(originWorldPos);
      beacon.position.y += 0.3;
      markerGroup.add(beacon);

      // Ring pulse
      const ringGeo = new THREE.RingGeometry(1.0, 1.4, 24);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.copy(originWorldPos);
      ring.position.y += 0.35;
      markerGroup.add(ring);
    }

    // Destination Room pin
    if (selectedRoomId) {
      const destTile = roomMeshesById.get(selectedRoomId);
      if (destTile) {
        const destPos = new THREE.Vector3();
        destTile.getWorldPosition(destPos);

        const pinGroup = new THREE.Group();
        pinGroup.position.copy(destPos);
        pinGroup.position.y += 2.8;

        // Teardrop pin
        const sphere = new THREE.Mesh(
          new THREE.SphereGeometry(0.9, 16, 16),
          new THREE.MeshStandardMaterial({
            color: 0x3b82f6,
            emissive: 0x1d4ed8,
            emissiveIntensity: 0.5,
          })
        );
        sphere.position.y = 1.0;
        pinGroup.add(sphere);

        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(0.8, 1.4, 16),
          new THREE.MeshStandardMaterial({ color: 0x2563eb })
        );
        cone.rotation.x = Math.PI;
        cone.position.y = 0.2;
        pinGroup.add(cone);

        markerGroup.add(pinGroup);
      }
    }
  }

  function updateRouteMesh() {
    while (routeGroup.children.length > 0) {
      routeGroup.remove(routeGroup.children[0]);
    }

    if (!activeRoute || !activeRoute.waypoints || activeRoute.waypoints.length < 2) {
      return;
    }

    const points = activeRoute.waypoints.map((wp) => {
      const y = wp.y * floorSpacing + 0.65;
      return new THREE.Vector3(wp.x, y, wp.z);
    });

    // Create curve / polyline
    const curve = new THREE.CatmullRomCurve3(points, false, 'chordal', 0.2);
    const tubeGeo = new THREE.TubeGeometry(curve, 70, 0.28, 10, false);

    // Glowing vibrant blue route material
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.8,
      roughness: 0.2,
      metalness: 0.1,
    });
    const tube = new THREE.Mesh(tubeGeo, tubeMat);
    routeGroup.add(tube);

    // Waypoint dots
    points.forEach((pt, i) => {
      const isEndpoint = i === 0 || i === points.length - 1;
      const dotGeo = new THREE.SphereGeometry(isEndpoint ? 0.7 : 0.45, 12, 12);
      const dotMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0x10b981 : 0x38bdf8,
      });
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.position.copy(pt);
      routeGroup.add(dot);
    });
  }

  // Camera animation and update
  function updateCamera() {
    if (viewMode === 'plan') {
      activeCamera = orthoCamera;
      orthoCamera.position.set(0, 90, 0);
      orthoCamera.lookAt(0, currentLevel * floorSpacing, 0);
      orthoCamera.updateProjectionMatrix();
    } else {
      activeCamera = camera;
      const x = radius * Math.sin(phi) * Math.sin(theta);
      const y = radius * Math.cos(phi);
      const z = radius * Math.sin(phi) * Math.cos(theta);

      camera.position.set(target.x + x, target.y + y, target.z + z);
      camera.lookAt(target);
    }

    // Azimuth bearing for compass rose
    const bearing = theta % (2 * Math.PI);
    onCameraRotate(bearing);
  }

  // Event handlers for interaction
  let isDragging = false;
  let lastX = 0;
  let lastY = 0;
  let downX = 0;
  let downY = 0;

  function onPointerDown(e) {
    isDragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    downX = e.clientX;
    downY = e.clientY;
  }

  function onPointerMove(e) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    if (isDragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      desiredTheta -= dx * 0.007;
      desiredPhi -= dy * 0.005;
      desiredPhi = Math.max(0.1, Math.min(Math.PI * 0.48, desiredPhi));
    } else {
      // Hover check
      raycaster.setFromCamera(pointer, activeCamera);
      const hits = raycaster.intersectObjects(pickableMeshes, false);
      if (hits.length > 0) {
        const hitRoom = hits[0].object.userData.roomId;
        if (hitRoom !== highlightedRoomId) {
          highlightedRoomId = hitRoom;
          canvas.style.cursor = 'pointer';
          updateVisuals();
        }
      } else if (highlightedRoomId) {
        highlightedRoomId = null;
        canvas.style.cursor = 'default';
        updateVisuals();
      }
    }
  }

  function onPointerUp(e) {
    if (!isDragging) return;
    isDragging = false;

    const dx = e.clientX - downX;
    const dy = e.clientY - downY;
    if (Math.hypot(dx, dy) < 6) {
      // Click selection
      raycaster.setFromCamera(pointer, activeCamera);
      const hits = raycaster.intersectObjects(pickableMeshes, false);
      if (hits.length > 0) {
        const selectedId = hits[0].object.userData.roomId;
        const level = hits[0].object.userData.level;
        onRoomSelect(selectedId, level);
      }
    }
  }

  function onWheel(e) {
    e.preventDefault();
    if (viewMode === 'plan') {
      const zoomFactor = e.deltaY > 0 ? 1.1 : 0.9;
      orthoCamera.zoom = Math.max(0.5, Math.min(3.0, orthoCamera.zoom / zoomFactor));
      orthoCamera.updateProjectionMatrix();
    } else {
      desiredRadius += e.deltaY * 0.06;
      desiredRadius = Math.max(25, Math.min(130, desiredRadius));
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  // Animation Loop
  let rafId = null;
  let pulseTimer = 0;

  function renderLoop() {
    rafId = requestAnimationFrame(renderLoop);

    // Smooth camera damping
    theta += (desiredTheta - theta) * 0.12;
    phi += (desiredPhi - phi) * 0.12;
    radius += (desiredRadius - radius) * 0.12;
    target.lerp(desiredTarget, 0.12);

    updateCamera();

    // Pulse markers
    pulseTimer += 0.035;
    if (markerGroup.children.length > 0) {
      markerGroup.children.forEach((child) => {
        if (child.isMesh && child.geometry.type === 'RingGeometry') {
          const s = 1 + Math.sin(pulseTimer * 3) * 0.15;
          child.scale.set(s, s, 1);
        }
      });
    }

    renderer.render(scene, activeCamera);
  }

  rafId = requestAnimationFrame(renderLoop);

  // Public Interface
  return {
    setLevel(lvl) {
      currentLevel = lvl;
      desiredTarget.set(0, lvl * floorSpacing + 1.5, 0);
      updateVisuals();
    },

    selectRoom(roomId, lvl) {
      selectedRoomId = roomId;
      if (typeof lvl === 'number') {
        currentLevel = lvl;
      }
      const roomTile = roomMeshesById.get(roomId);
      if (roomTile) {
        const wp = new THREE.Vector3();
        roomTile.getWorldPosition(wp);
        desiredTarget.set(wp.x, wp.y + 1.5, wp.z);
        desiredRadius = 45;
      }
      updateVisuals();
    },

    setRoute(routeData) {
      activeRoute = routeData;
      if (routeData?.to) {
        selectedRoomId = routeData.to.id;
        currentLevel = routeData.to.level;
        desiredTarget.set(routeData.to.x, currentLevel * floorSpacing + 1.5, routeData.to.z);
      }
      updateVisuals();
    },

    clearRoute() {
      activeRoute = null;
      updateVisuals();
    },

    setUserOrigin(originRoomId) {
      userOriginId = originRoomId;
      updateVisuals();
    },

    setViewMode(mode) {
      viewMode = mode;
      if (mode === 'plan') {
        orthoCamera.zoom = 1.0;
        orthoCamera.updateProjectionMatrix();
      } else if (mode === '3d') {
        desiredTheta = Math.PI * 0.25;
        desiredPhi = Math.PI * 0.32;
        desiredRadius = 75;
      } else if (mode === 'walk') {
        desiredPhi = Math.PI * 0.48; // eye level
        desiredRadius = 32;
      }
      updateCamera();
    },

    zoomIn() {
      if (viewMode === 'plan') {
        orthoCamera.zoom = Math.min(3.0, orthoCamera.zoom * 1.25);
        orthoCamera.updateProjectionMatrix();
      } else {
        desiredRadius = Math.max(25, desiredRadius * 0.8);
      }
    },

    zoomOut() {
      if (viewMode === 'plan') {
        orthoCamera.zoom = Math.max(0.5, orthoCamera.zoom * 0.8);
        orthoCamera.updateProjectionMatrix();
      } else {
        desiredRadius = Math.min(130, desiredRadius * 1.25);
      }
    },

    resetCamera() {
      desiredTheta = Math.PI * 0.25;
      desiredPhi = Math.PI * 0.32;
      desiredRadius = 75;
      desiredTarget.set(0, currentLevel * floorSpacing + 1.5, 0);
    },

    overviewAllFloors() {
      desiredTheta = Math.PI * 0.3;
      desiredPhi = Math.PI * 0.35;
      desiredRadius = 110;
      desiredTarget.set(0, 12, 0);
    },

    resize(newW, newH) {
      width = newW;
      height = newH;
      renderer.setSize(newW, newH, false);
      camera.aspect = newW / newH;
      camera.updateProjectionMatrix();

      orthoCamera.left = -35;
      orthoCamera.right = 35;
      orthoCamera.top = 35 * (newH / newW);
      orthoCamera.bottom = -35 * (newH / newW);
      orthoCamera.updateProjectionMatrix();
    },

    dispose() {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      renderer.dispose();
    },
  };
}
