document.addEventListener('DOMContentLoaded', () => {
    // Initialize Lucide Icons on page load
    lucide.createIcons();

    /* ==========================================================================
       DYNAMIC SCREENSHOT CANVAS CROPPER SYSTEM
       ========================================================================== */
    const CROP_AREAS = {
        bike: { x: 180, y: 72, w: 55, h: 55 },
        pickup: { x: 135, y: 284, w: 92, h: 36 },
        pickupView: { x: 24, y: 516, w: 145, h: 44 },
        share: { x: 312, y: 516, w: 44, h: 44 },
        safety: { x: 364, y: 516, w: 84, h: 44 }
    };

    let activeCrops = null;

    function generateCrops(imgElement) {
        try {
            const naturalWidth = imgElement.naturalWidth;
            const naturalHeight = imgElement.naturalHeight;
            
            if (naturalWidth === 0 || naturalHeight === 0) {
                console.warn("Cannot generate crops: natural dimensions are 0.");
                return;
            }

            // Calculations based on screenshot width = 462, height = 1024
            const scaleX = naturalWidth / 462;
            const scaleY = naturalHeight / 1024;
            const croppedUrls = {};

            Object.keys(CROP_AREAS).forEach(key => {
                const area = CROP_AREAS[key];
                const canvas = document.createElement('canvas');
                const scaledW = Math.round(area.w * scaleX);
                const scaledH = Math.round(area.h * scaleY);
                canvas.width = scaledW;
                canvas.height = scaledH;

                const ctx = canvas.getContext('2d');
                ctx.drawImage(
                    imgElement,
                    Math.round(area.x * scaleX),
                    Math.round(area.y * scaleY),
                    scaledW,
                    scaledH,
                    0,
                    0,
                    scaledW,
                    scaledH
                );
                croppedUrls[key] = canvas.toDataURL();
            });

            activeCrops = croppedUrls;
            applyCropsToUI(croppedUrls);
        } catch (e) {
            console.error("Error cropping screenshot image: ", e);
        }
    }

    function applyCropsToUI(urls) {
        if (!urls) return;

        // Apply to Bottom Left: Pickup View Button
        const wrapperPickupView = document.getElementById('crop-pickup-view-wrapper');
        if (wrapperPickupView && urls.pickupView) {
            wrapperPickupView.innerHTML = `<img src="${urls.pickupView}" class="cropped-btn-img" alt="Pickup View">`;
            document.getElementById('btn-pickup-view').classList.add('is-cropped');
        }

        // Apply to Bottom Right: Share Circle Button
        const wrapperShare = document.getElementById('crop-share-wrapper');
        if (wrapperShare && urls.share) {
            wrapperShare.innerHTML = `<img src="${urls.share}" class="cropped-btn-img" alt="Share">`;
            document.getElementById('fab-share').classList.add('is-cropped');
        }

        // Apply to Bottom Right: Safety Pill Button
        const wrapperSafety = document.getElementById('crop-safety-wrapper');
        if (wrapperSafety && urls.safety) {
            wrapperSafety.innerHTML = `<img src="${urls.safety}" class="cropped-btn-img" alt="Safety">`;
            document.getElementById('fab-safety').classList.add('is-cropped');
        }

        // Apply to Leaflet Map pickup marker
        if (pickupMarker && urls.pickup && typeof L !== 'undefined') {
            const pickupCropIcon = L.divIcon({
                className: 'custom-pickup-marker is-cropped',
                html: `<img src="${urls.pickup}" class="cropped-marker-img" style="width: 92px; height: 36px; filter: drop-shadow(0 3px 5px rgba(0,0,0,0.15));">`,
                iconSize: [92, 36],
                iconAnchor: [46, 18]
            });
            pickupMarker.setIcon(pickupCropIcon);
        }

        // Apply to Leaflet Map bike marker
        if (bikeMarker && urls.bike && typeof L !== 'undefined') {
            const bikeCropIcon = L.divIcon({
                className: 'custom-bike-marker is-cropped',
                html: `
                    <div class="bike-marker-icon">
                        <div class="bike-marker-pulse"></div>
                        <img src="${urls.bike}" class="cropped-marker-img" style="width: 55px; height: 55px;">
                    </div>
                `,
                iconSize: [55, 55],
                iconAnchor: [27, 27]
            });
            bikeMarker.setIcon(bikeCropIcon);
        }
    }

    /* ==========================================================================
       LEFT PHONE: DYNAMIC SCREENSHOT LOADER WITH SECURITY FALLBACK
       ========================================================================== */
    const screenshotImg = document.getElementById('current-ui-screenshot');
    const imageFallback = document.getElementById('image-fallback');
    const screenshotUploader = document.getElementById('screenshot-uploader');

    // Trigger cropping when the image loads
    screenshotImg.onload = () => {
        console.log("Screenshot image loaded. Generating crops...");
        generateCrops(screenshotImg);
    };

    // Detect if browser blocks loading the screenshot from local filesystem
    screenshotImg.addEventListener('error', () => {
        console.warn("Screenshot path blocked or not found. Activating manual uploader fallback.");
        imageFallback.classList.remove('hidden');
        screenshotImg.style.display = 'none';
    });

    // Handle manual screenshot upload
    screenshotUploader.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const fileReader = new FileReader();
            fileReader.onload = (event) => {
                screenshotImg.src = event.target.result;
                screenshotImg.style.display = 'block';
                imageFallback.classList.add('hidden');
            };
            fileReader.readAsDataURL(file);
        }
    });

    // Check if the image is already loaded (cached case)
    if (screenshotImg.complete && screenshotImg.naturalWidth > 0) {
        console.log("Screenshot was already loaded from cache. Generating crops...");
        generateCrops(screenshotImg);
    }


    /* ==========================================================================
       RIGHT PHONE: LEAFLET.JS MAP & DYNAMIC ANIMATION SYSTEM
       ========================================================================== */
    let map;
    let bikeMarker;
    let pickupMarker;
    let routeLine;

    // Approximate Coordinates for Visakhapatnam Vuda Colony based on the screenshot
    const pickupCoords = [17.7312, 83.3157];
    const captainStartCoords = [17.7350, 83.3180];
    
    // Smooth navigation coordinates for live track simulation
    const routeCoordinates = [
        { lat: 17.7350, lng: 83.3180 }, // Start
        { lat: 17.7342, lng: 83.3174 },
        { lat: 17.7335, lng: 83.3168 },
        { lat: 17.7324, lng: 83.3161 },
        { lat: 17.7316, lng: 83.3158 },
        { lat: 17.7312, lng: 83.3157 }  // End
    ];

    const mapFallback = document.getElementById('map-fallback');
    try {
        if (typeof L !== 'undefined') {
            // Setup Leaflet map instance (disable standard controls for visual mockup elegance)
            map = L.map('map', {
                zoomControl: false,
                attributionControl: false
            }).setView([17.7332, 83.3165], 16);

            // Use CartoDB Positron tile theme for a minimal, premium UI map background
            L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
                maxZoom: 19,
                subdomains: 'abcd'
            }).addTo(map);

            // Add the blue navigation line
            routeLine = L.polyline(routeCoordinates.map(c => [c.lat, c.lng]), {
                color: '#2563EB', // Modern Google Maps Blue
                weight: 6,
                opacity: 0.9,
                lineJoin: 'round',
                lineCap: 'round'
            }).addTo(map);

            // Create modern pickup point marker with blue styling
            const pickupIcon = L.divIcon({
                className: 'custom-pickup-marker', // This class is used for the pulsing animation
                html: `<div class="pickup-tooltip-badge"><i data-lucide="map-pin" style="width:12px;height:12px;margin-right:2px;"></i>Pickup</div>`,
                iconSize: [80, 30],
                iconAnchor: [40, 24]
            });
            pickupMarker = L.marker(pickupCoords, { icon: pickupIcon }).addTo(map);

            // Create Animated Captain Bike Marker
            const bikeIcon = L.divIcon({
                className: 'custom-bike-marker',
                html: `
                    <div class="bike-marker-icon">
                        <div class="bike-marker-pulse"></div>
                        <div class="bike-marker-circle">
                            <i data-lucide="bike" style="width:16px;height:16px; transform: rotate(0deg);"></i>
                        </div>
                    </div>
                `,
                iconSize: [32, 32],
                iconAnchor: [16, 16]
            });
            bikeMarker = L.marker(captainStartCoords, { icon: bikeIcon }).addTo(map);

            // Refresh lucide icons inside map layer
            lucide.createIcons();

            // Apply crops to map markers if they were already generated before map was loaded
            if (activeCrops) {
                applyCropsToUI(activeCrops);
            }

        } else {
            // Leaflet JS failed to load (offline or CDN blocked)
            mapFallback.classList.remove('hidden');
        }
    } catch (e) {
        console.warn("Mapping Initialization Failed, falling back to static graphic:", e);
        mapFallback.classList.remove('hidden');
    }


    /* ==========================================================================
       RIGHT PHONE: INTERACTIVE BOTTOM SHEET
       ========================================================================== */
    const sheet = document.getElementById('bottom-sheet');
    const sheetContent = document.querySelector('.bottom-sheet');
    let isDragging = false;
    let startY, startHeight;

    const SNAP_POINTS = {
        COLLAPSED: window.innerHeight * 0.15,
        HALF: window.innerHeight * 0.45,
        FULL: window.innerHeight * 0.85
    };

    const setSheetHeight = (height) => {
        sheet.style.height = `${height}px`;
        sheet.classList.toggle('full', height > SNAP_POINTS.HALF + 50);
    };

    const onDragStart = (e) => {
        isDragging = true;
        startY = e.pageY || e.touches?.[0].pageY;
        startHeight = sheet.offsetHeight;
        sheet.style.transition = 'none'; // Disable transition during drag
    };

    const onDragMove = (e) => {
        if (!isDragging) return;
        const currentY = e.pageY || e.touches?.[0].pageY;
        const delta = startY - currentY;
        const newHeight = startHeight + delta;
        setSheetHeight(newHeight);
    };

    const onDragEnd = () => {
        if (!isDragging) return;
        isDragging = false;
        sheet.style.transition = 'height 0.4s cubic-bezier(0.4, 0, 0.2, 1)'; // Re-enable transition
        const currentHeight = sheet.offsetHeight;

        // Find the closest snap point
        const { COLLAPSED, HALF, FULL } = SNAP_POINTS;
        const points = [COLLAPSED, HALF, FULL];
        const closestSnap = points.reduce((prev, curr) => {
            return (Math.abs(curr - currentHeight) < Math.abs(prev - currentHeight) ? curr : prev);
        });

        setSheetHeight(closestSnap);
    };

    sheet.addEventListener('mousedown', onDragStart);
    sheet.addEventListener('touchstart', onDragStart);
    window.addEventListener('mousemove', onDragMove);
    window.addEventListener('touchmove', onDragMove);
    window.addEventListener('mouseup', onDragEnd);
    window.addEventListener('touchend', onDragEnd);

    // Initialize sheet state
    setSheetHeight(SNAP_POINTS.HALF);


    /* ==========================================================================
       RIGHT PHONE: EXPANDABLE FLOATING ACTION BUTTON (FAB)
       ========================================================================== */
    const fabContainer = document.getElementById('fab-container');
    const fabMain = document.getElementById('fab-main');

    fabMain.addEventListener('click', (e) => {
        e.stopPropagation();
        fabContainer.classList.toggle('open');
    });

    document.addEventListener('click', (e) => {
        if (!fabContainer.contains(e.target) && fabContainer.classList.contains('open')) {
            fabContainer.classList.remove('open');
        }
    });


    /* ==========================================================================
       RIGHT PHONE: INTERACTIVE CHAT SIMULATOR
       ========================================================================== */
    const fabChat = document.getElementById('fab-chat');
    const closeChat = document.getElementById('close-chat');
    const chatDrawer = document.getElementById('chat-drawer');
    const chatInputField = document.getElementById('chat-input-field');
    const chatMessageList = document.getElementById('chat-message-list');
    const chatBadge = document.getElementById('chat-badge');
    const quickReplyChips = document.querySelectorAll('.quick-reply-chip');

    // Open Chat drawer
    fabChat.addEventListener('click', () => {
        chatDrawer.classList.remove('hidden');
        if (chatBadge) chatBadge.classList.add('hidden');
        chatInputField.focus();
        fabContainer.classList.remove('open'); // Close FAB menu
    });

    // Close Chat drawer
    closeChat.addEventListener('click', () => {
        chatDrawer.classList.add('hidden');
    });

    // Quick Replies
    quickReplyChips.forEach(chip => {
        chip.addEventListener('click', () => {
            const message = chip.textContent;
            addMessage(message, 'outgoing');
            simulateReply();
        });
    });

    // Message handler functions
    const addMessage = (text, type = 'outgoing') => {
        const msgDiv = document.createElement('div');
        msgDiv.className = `msg bubble-${type}`;
        
        const now = new Date();
        const hours = now.getHours();
        const minutes = now.getMinutes().toString().padStart(2, '0');
        const ampm = hours >= 12 ? 'PM' : 'AM';
        const formattedTime = `${hours % 12 || 12}:${minutes} ${ampm}`;

        msgDiv.innerHTML = `
            <p>${escapeHtml(text)}</p>
            <span class="timestamp">${formattedTime}</span>
        `;
        
        chatMessageList.appendChild(msgDiv);
        chatMessageList.scrollTop = chatMessageList.scrollHeight;
    };

    const simulateReply = () => {
        setTimeout(() => {
            const replies = [
                "Understood, I am reaching the water tank.",
                "Yes sir, I will see you in 1 minute.",
                "Okay sure, I will wait."
            ];
            const randomReply = replies[Math.floor(Math.random() * replies.length)];
            addMessage(randomReply, 'incoming');
        }, 1500);
    };

    const escapeHtml = (text) => {
        const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
        return text.replace(/[&<>"']/g, (m) => map[m]);
    };

    const handleSendMessage = () => {
        const messageText = chatInputField.value.trim();
        if (messageText === '') return;

        addMessage(messageText, 'outgoing');
        chatInputField.value = '';

        simulateReply();
    };

    document.getElementById('send-msg-btn').addEventListener('click', handleSendMessage);
    chatInputField.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') handleSendMessage();
    });


    /* ==========================================================================
       RIGHT PHONE: SECURE VOICE CALL POPUP SIMULATOR
       ========================================================================== */
    const fabCall = document.getElementById('fab-call');
    const headerCall = document.querySelector('.header-call-icon');
    const callPopup = document.getElementById('call-popup');
    const endCallBtn = document.getElementById('end-call-btn');

    const openCallPopup = () => {
        callPopup.classList.remove('hidden');
        fabContainer.classList.remove('open');
    };

    const closeCallPopup = () => {
        callPopup.classList.add('hidden');
    };

    fabCall.addEventListener('click', openCallPopup);
    headerCall.addEventListener('click', openCallPopup);
    endCallBtn.addEventListener('click', closeCallPopup);

    // Close call on click overlay background
    callPopup.addEventListener('click', (e) => {
        if (e.target === callPopup) closeCallPopup();
    });


    /* ==========================================================================
       RIGHT PHONE: SAFETY CONTROL CENTER MODAL
       ========================================================================== */
    const fabSafety = document.getElementById('fab-safety');
    const closeSafety = document.getElementById('close-safety');
    const safetyModal = document.getElementById('safety-modal');

    const openSafetyModal = () => {
        safetyModal.classList.remove('hidden');
        fabContainer.classList.remove('open');
    };

    const closeSafetyModal = () => {
        safetyModal.classList.add('hidden');
    };

    fabSafety.addEventListener('click', openSafetyModal);
    closeSafety.addEventListener('click', closeSafetyModal);

    // Close safety modal on click overlay background
    safetyModal.addEventListener('click', (e) => {
        if (e.target === safetyModal) closeSafetyModal();
    });

    // Safety options trigger alerts
    const safetyBtns = safetyModal.querySelectorAll('.safety-opt-btn');
    safetyBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
            const title = btn.querySelector('.opt-title').textContent.trim();
            showToast({
                message: `${title} feature activated.`,
                icon: 'shield-check',
            });
            closeSafetyModal();
        });
    });

    /* ==========================================================================
       RIGHT PHONE: PICKUP VIEW INTERACTIVE BUTTON
       ========================================================================== */
    const btnPickupView = document.getElementById('btn-pickup-view');
    if (btnPickupView) {
        btnPickupView.addEventListener('click', () => {
            if (map) {
                map.setView(pickupCoords, 17, { animate: true, duration: 1.5 });
            }
        });
    }


    /* ==========================================================================
       RIGHT PHONE: TRIP SHARING & TOAST NOTIFICATION SYSTEM
       ========================================================================== */
    const fabShare = document.getElementById('fab-share');
    const toastElement = document.getElementById('share-toast');

    const showToast = ({ message, icon = 'check-circle', duration = 3000 }) => {
        toastElement.innerHTML = `<i data-lucide="${icon}"></i><span>${message}</span>`;
        lucide.createIcons({
            nodes: [toastElement.querySelector('i')]
        });
        toastElement.classList.add('show');

        setTimeout(() => {
            toastElement.classList.remove('show');
        }, duration);
    };

    fabShare.addEventListener('click', () => {
        const trackingLink = 'https://rapido.in/track/AP40HP5236?sec=9472';

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(trackingLink)
                .then(() => showToast({ message: 'Tracking link copied to clipboard!' }))
                .catch(() => showToast({ message: 'Could not copy link.', icon: 'alert-circle' }));
        } else {
            showToast({ message: 'Live sharing link is ready.' });
        }
        fabContainer.classList.remove('open');
    });


    /* ==========================================================================
       DYNAMIC RIDE PROGRESS & ANIMATION SIMULATOR
       ========================================================================== */
    const rideState = {
        step: 0,
        statuses: [
            { eta: 2, distance: 450, text: "Captain accepted your ride", toast: "Captain has accepted your ride!" },
            { eta: 1, distance: 250, text: "Approaching your location", toast: "Captain is nearby." },
            { eta: 1, distance: 50, text: "Turning onto your street", toast: null },
            { eta: 0, distance: 0, text: "Captain has arrived", toast: "Captain has arrived!" },
            { eta: 0, distance: 0, text: "Waiting at pickup spot", toast: null },
            { eta: 5, distance: 2400, text: "On the way to destination", toast: "Your ride has started." },
            { eta: 0, distance: 0, text: "You've reached your destination", toast: "You have reached your destination!" }
        ],
        timelineSteps: document.querySelectorAll('.timeline-item')
    };

    const arrivalStatusEl = document.querySelector('.arrival-status-badge h2');
    const arrivalSubtextEl = document.querySelector('.arrival-status-badge p');
    const progressBarEl = document.querySelector('.progress-bar');

    function updateRideUI(state) {
        // Update Arrival Card
        arrivalStatusEl.innerHTML = state.eta > 0 ? `Pickup in <span class="highlight-green">${state.eta} min</span>` : `Captain has <span class="highlight-green">Arrived</span>`;
        arrivalSubtextEl.textContent = state.text;
        progressBarEl.style.width = `${(rideState.step / (rideState.statuses.length - 1)) * 100}%`;

        // Show Toast Notification
        if (state.toast) {
            showToast({ message: state.toast, icon: 'map-pin' });
        }

        // Update Timeline
        rideState.timelineSteps.forEach((item, i) => {
            const stepIndex = parseInt(item.dataset.step, 10);
            let currentTimelineStep = 1;
            if (rideState.step >= 1 && rideState.step <= 4) currentTimelineStep = 2;
            if (rideState.step === 5) currentTimelineStep = 3;
            if (rideState.step === 6) currentTimelineStep = 4;

            item.classList.remove('completed', 'current');
            if (stepIndex < currentTimelineStep) {
                item.classList.add('completed');
            } else if (stepIndex === currentTimelineStep) {
                item.classList.add('current');
            }
        });

        // Animate Map Marker
        if (map && bikeMarker) {
            const routeIndex = Math.min(rideState.step, routeCoordinates.length - 1);
            const nextCoords = routeCoordinates[routeIndex];
            
            // Calculate rotation
            if (routeIndex > 0) {
                const prevCoords = routeCoordinates[routeIndex - 1];
                const bearing = Math.atan2(nextCoords.lng - prevCoords.lng, nextCoords.lat - prevCoords.lat) * (180 / Math.PI);
                const iconEl = bikeMarker.getElement().querySelector('.lucide-bike');
                if(iconEl) iconEl.style.transform = `rotate(${bearing}deg)`;
            }

            // Pan and zoom map
            const distanceToPickup = map.distance(nextCoords, pickupCoords);
            const zoomLevel = distanceToPickup < 200 ? 18 : 17;
            map.flyTo(nextCoords, zoomLevel, { animate: true, duration: 1.5 });
            bikeMarker.setLatLng(nextCoords);
        }
    }

    // Simulation Loop
    const simulationInterval = setInterval(() => {
        rideState.step++;
        if (rideState.step >= rideState.statuses.length) {
            clearInterval(simulationInterval);
            // Final state
            arrivalStatusEl.innerHTML = `Ride <span class="highlight-green">Complete</span>`;
            arrivalSubtextEl.textContent = "Thank you for riding with Rapido!";
            return;
        }
        updateRideUI(rideState.statuses[rideState.step]);
    }, 4000);

    // Initial State
    updateRideUI(rideState.statuses[0]);

});
