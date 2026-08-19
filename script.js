const socket = io();

let myRole = null;
let myName = null;

let replyingTo = null;

let currentStream = null;
let cameraStream = null;

let peerConnections = {};
let waitingViewers = [];
let pendingIceCandidates = {};


// =====================================================
// ELEMENT
// =====================================================

const liveVideo =
    document.getElementById("liveVideo");

const liveBadge =
    document.getElementById("liveBadge");

const videoPlaceholder =
    document.getElementById("videoPlaceholder");

const startLiveBtn =
    document.getElementById("startLiveBtn");

const shareScreenBtn =
    document.getElementById("shareScreenBtn");

const stopLiveBtn =
    document.getElementById("stopLiveBtn");

const toggleMicBtn =
    document.getElementById("toggleMicBtn");

const toggleCameraBtn =
    document.getElementById("toggleCameraBtn");

const liveStatus =
    document.getElementById("liveStatus");

const fullscreenBtn =
    document.getElementById("fullscreenBtn");

const videoContainer =
    document.querySelector(".video-container");

const chatMessages =
    document.getElementById("chatMessages");

const chatInput =
    document.getElementById("chatInput");

const sendChatBtn =
    document.getElementById("sendChatBtn");

const viewerCount =
    document.getElementById("viewerCount");


// =====================================================
// NAMA USER
// =====================================================

function getUserName(role) {

    if (role === "host") {
        return "Host";
    }

    let savedName =
        localStorage.getItem("rjk97_username");

    if (savedName) {
        return savedName;
    }

    let name =
        prompt("Masukkan nama kamu:");

    if (!name || !name.trim()) {
        name = "Viewer";
    }

    name =
        name.trim().slice(0, 30);

    localStorage.setItem(
        "rjk97_username",
        name
    );

    return name;
}


// =====================================================
// ROLE
// =====================================================

socket.on("role", (role) => {

    myRole = role;

    myName = getUserName(role);

    console.log(
        "Role:",
        myRole,
        "Nama:",
        myName
    );

    socket.emit(
        "set-name",
        myName
    );

    const liveControls =
        document.querySelector(".live-controls");


    if (role === "viewer") {

        if (liveControls) {
            liveControls.style.display =
                "none";
        }

        liveStatus.textContent =
            "Status: Menunggu Host 🔴";

        liveBadge.classList.remove(
            "active"
        );

    }


    if (role === "host") {

        if (liveControls) {
            liveControls.style.display =
                "block";
        }

        liveStatus.textContent =
            "Status: Belum live";

        liveBadge.classList.remove(
            "active"
        );

    }

});


// =====================================================
// HOST - START CAMERA / LIVE
// =====================================================

startLiveBtn.addEventListener(
    "click",
    async () => {

        if (myRole !== "host") {
            return;
        }

        try {

            cameraStream =
                await navigator.mediaDevices
                    .getUserMedia({
                        video: true,
                        audio: true
                    });

            currentStream =
                cameraStream;


            liveVideo.srcObject =
                currentStream;

            liveVideo.classList.remove(
                "viewer-video",
                "screen-share"
            );

            liveVideo.classList.add(
                "host-camera"
            );

            videoPlaceholder.classList.add(
                "hidden"
            );

            liveStatus.textContent =
                "Status: Live kamera 🔴";

            await liveVideo.play();

            liveBadge.classList.add(
                "active"
            );


            console.log(
                "🔴 Host camera aktif"
            );


            socket.emit(
                "live-started"
            );


            const viewersToConnect =
                [...waitingViewers];

            waitingViewers = [];


            for (
                const viewerId of viewersToConnect
            ) {

                await createOfferForViewer(
                    viewerId
                );

            }

        } catch (error) {

            console.error(
                "Camera error:",
                error
            );

            liveStatus.textContent =
                "Kamera tidak dapat digunakan.";

            liveBadge.classList.remove(
                "active"
            );

        }

    }
);


// =====================================================
// VIEWER READY
// =====================================================

socket.on(
    "viewer-ready",
    async (viewerId) => {

        if (myRole !== "host") {
            return;
        }

        console.log(
            "Viewer siap:",
            viewerId
        );


        if (!currentStream) {

            if (
                !waitingViewers.includes(
                    viewerId
                )
            ) {

                waitingViewers.push(
                    viewerId
                );

            }

            console.log(
                "Viewer menunggu Host live:",
                viewerId
            );

            return;
        }


        console.log(
            "Host sudah live, kirim offer:",
            viewerId
        );


        await createOfferForViewer(
            viewerId
        );

    }
);


// =====================================================
// WEBRTC PEER CONNECTION
// =====================================================

function createPeerConnection(
    targetId
) {

    const peerConnection =
        new RTCPeerConnection({

            iceServers: [
                {
                    urls:
                        "stun:stun.l.google.com:19302"
                }
            ]

        });


    peerConnection.onicecandidate =
        (event) => {

            if (!event.candidate) {
                return;
            }

            socket.emit(
                "ice-candidate",
                {
                    targetId:
                        targetId,

                    candidate:
                        event.candidate
                }
            );

        };


    peerConnection.ontrack =
        (event) => {

            console.log(
                "🎥 Stream diterima dari:",
                targetId
            );


            const remoteStream =
                event.streams[0];


            if (!remoteStream) {

                console.error(
                    "Remote stream tidak ditemukan"
                );

                return;
            }


            liveVideo.srcObject =
                remoteStream;


            liveVideo.classList.remove(
                "host-camera",
                "screen-share"
            );

            liveVideo.classList.add(
                "viewer-video"
            );


            videoPlaceholder.classList.add(
                "hidden"
            );


            liveBadge.classList.add(
                "active"
            );


            liveStatus.textContent =
                "Status: Live 🔴";


            liveVideo.play()
                .catch(
                    (error) => {

                        console.error(
                            "Video play error:",
                            error
                        );

                    }
                );

        };


    peerConnection
        .onconnectionstatechange =
        () => {

            console.log(
                "WebRTC connection:",
                targetId,
                peerConnection.connectionState
            );


            if (
                peerConnection.connectionState ===
                "connected"
            ) {

                console.log(
                    "✅ WEBRTC CONNECTED:",
                    targetId
                );

            }


            if (
                peerConnection.connectionState ===
                "failed"
            ) {

                console.error(
                    "❌ WebRTC connection gagal:",
                    targetId
                );

            }

        };


    return peerConnection;

}


// =====================================================
// PROCESS PENDING ICE
// =====================================================

async function processPendingIceCandidates(
    targetId
) {

    const candidates =
        pendingIceCandidates[targetId];


    if (
        !candidates ||
        candidates.length === 0
    ) {
        return;
    }


    const peerConnection =
        peerConnections[targetId];


    if (!peerConnection) {
        return;
    }


    for (
        const candidate of candidates
    ) {

        try {

            await peerConnection.addIceCandidate(
                new RTCIceCandidate(candidate)
            );

        } catch (error) {

            console.error(
                "Pending ICE error:",
                error
            );

        }

    }


    delete pendingIceCandidates[
        targetId
    ];

}


// =====================================================
// CREATE OFFER
// =====================================================

async function createOfferForViewer(
    viewerId
) {

    if (!currentStream) {

        console.warn(
            "Tidak ada stream untuk dikirim"
        );

        return;
    }


    if (peerConnections[viewerId]) {

        try {

            peerConnections[viewerId]
                .close();

        } catch (error) {

            console.warn(
                "Gagal menutup peer lama:",
                error
            );

        }

    }


    const peerConnection =
        createPeerConnection(
            viewerId
        );


    peerConnections[viewerId] =
        peerConnection;


    currentStream
        .getTracks()
        .forEach(
            (track) => {

                peerConnection.addTrack(
                    track,
                    currentStream
                );

            }
        );


    const offer =
        await peerConnection
            .createOffer();


    await peerConnection
        .setLocalDescription(
            offer
        );


    socket.emit(
        "offer",
        {
            viewerId:
                viewerId,

            offer:
                peerConnection.localDescription
        }
    );


    console.log(
        "📡 Offer dikirim ke viewer:",
        viewerId
    );

}


// =====================================================
// VIEWER - RECEIVE OFFER
// =====================================================

socket.on(
    "offer",
    async ({ hostId, offer }) => {

        if (myRole !== "viewer") {
            return;
        }


        console.log(
            "📡 Offer diterima dari Host"
        );


        if (peerConnections[hostId]) {

            try {

                peerConnections[hostId]
                    .close();

            } catch (error) {

                console.warn(
                    "Peer lama gagal ditutup:",
                    error
                );

            }

        }


        const peerConnection =
            createPeerConnection(
                hostId
            );


        peerConnections[hostId] =
            peerConnection;


        try {

            await peerConnection
                .setRemoteDescription(
                    new RTCSessionDescription(
                        offer
                    )
                );


            await processPendingIceCandidates(
                hostId
            );


            const answer =
                await peerConnection
                    .createAnswer();


            await peerConnection
                .setLocalDescription(
                    answer
                );


            socket.emit(
                "answer",
                {
                    hostId:
                        hostId,

                    answer:
                        peerConnection.localDescription
                }
            );


            console.log(
                "📡 Answer dikirim ke Host"
            );

        } catch (error) {

            console.error(
                "Offer processing error:",
                error
            );

        }

    }
);


// =====================================================
// HOST - RECEIVE ANSWER
// =====================================================

socket.on(
    "answer",
    async ({ viewerId, answer }) => {

        const peerConnection =
            peerConnections[viewerId];


        if (!peerConnection) {
            return;
        }


        try {

            await peerConnection
                .setRemoteDescription(
                    new RTCSessionDescription(
                        answer
                    )
                );


            await processPendingIceCandidates(
                viewerId
            );


            console.log(
                "✅ Answer diterima dari Viewer:",
                viewerId
            );

        } catch (error) {

            console.error(
                "Answer error:",
                error
            );

        }

    }
);


// =====================================================
// ICE CANDIDATE
// =====================================================

socket.on(
    "ice-candidate",
    async ({ senderId, candidate }) => {

        const peerConnection =
            peerConnections[senderId];


        if (!peerConnection) {

            console.log(
                "Peer belum tersedia, ICE disimpan:",
                senderId
            );


            if (
                !pendingIceCandidates[
                    senderId
                ]
            ) {

                pendingIceCandidates[
                    senderId
                ] = [];

            }


            pendingIceCandidates[
                senderId
            ].push(candidate);

            return;

        }


        try {

            if (
                !peerConnection.remoteDescription ||
                !peerConnection.remoteDescription.type
            ) {

                if (
                    !pendingIceCandidates[
                        senderId
                    ]
                ) {

                    pendingIceCandidates[
                        senderId
                    ] = [];

                }


                pendingIceCandidates[
                    senderId
                ].push(candidate);

                return;

            }


            await peerConnection.addIceCandidate(
                new RTCIceCandidate(candidate)
            );

        } catch (error) {

            console.error(
                "ICE error:",
                error
            );

        }

    }
);

// =====================================================
// SHARE SCREEN
// =====================================================

shareScreenBtn.addEventListener(
    "click",
    async () => {

        if (myRole !== "host") {
            return;
        }


        if (!currentStream) {

            alert(
                "Start Live kamera terlebih dahulu."
            );

            return;
        }


        try {

            // Minta video + AUDIO dari screen/tab/window
            const screenStream =
    await navigator.mediaDevices
        .getDisplayMedia({
            video: {
                frameRate: {
                    ideal: 30,
                    max: 30
                },
                width: {
                    ideal: 1280,
                    max: 1920
                },
                height: {
                    ideal: 720,
                    max: 1080
                }
            },
            audio: true
        });


            const screenVideoTrack =
                screenStream.getVideoTracks()[0];

            const screenAudioTrack =
                screenStream.getAudioTracks()[0];


            if (!screenVideoTrack) {

                alert(
                    "Video screen tidak ditemukan."
                );

                return;
            }


            // ==========================================
            // TAMPILKAN SCREEN DI HOST
            // ==========================================

            currentStream =
                screenStream;


            liveVideo.srcObject =
                screenStream;


            liveVideo.classList.remove(
                "viewer-video",
                "host-camera"
            );

            liveVideo.classList.add(
                "screen-share"
            );


            videoPlaceholder.classList.add(
                "hidden"
            );


            liveBadge.classList.add(
                "active"
            );


            liveStatus.textContent =
                "Status: Share Screen 🖥️";


            await liveVideo.play()
                .catch(
                    (error) => {

                        console.warn(
                            "Host screen play:",
                            error
                        );

                    }
                );


            // ==========================================
            // KIRIM VIDEO + AUDIO KE SEMUA VIEWER
            // ==========================================

            for (
                const peer of Object.values(
                    peerConnections
                )
            ) {

                // --------------------------------------
                // VIDEO
                // --------------------------------------

                const videoSender =
                    peer.getSenders()
                        .find(
                            (sender) =>
                                sender.track &&
                                sender.track.kind ===
                                    "video"
                        );


                if (videoSender) {

                    try {

                        await videoSender.replaceTrack(
                            screenVideoTrack
                        );

                    } catch (error) {

                        console.error(
                            "Video replaceTrack error:",
                            error
                        );

                    }

                }


                // --------------------------------------
                // AUDIO
                // --------------------------------------

                const audioSender =
                    peer.getSenders()
                        .find(
                            (sender) =>
                                sender.track &&
                                sender.track.kind ===
                                    "audio"
                        );


                if (
                    audioSender &&
                    screenAudioTrack
                ) {

                    try {

                        await audioSender.replaceTrack(
                            screenAudioTrack
                        );

                        console.log(
                            "🔊 Audio screen dikirim ke viewer"
                        );

                    } catch (error) {

                        console.error(
                            "Audio replaceTrack error:",
                            error
                        );

                    }

                }


                // --------------------------------------
                // JIKA BELUM ADA AUDIO SENDER
                // --------------------------------------

                else if (
                    screenAudioTrack
                ) {

                    try {

                        peer.addTrack(
                            screenAudioTrack,
                            screenStream
                        );

                        console.log(
                            "🔊 Audio track baru ditambahkan"
                        );

                    } catch (error) {

                        console.error(
                            "Add audio track error:",
                            error
                        );

                    }

                }

            }


            console.log(
                "🖥️ Share screen + audio dikirim ke semua viewer"
            );


            // ==========================================
            // SCREEN SHARE BERHENTI
            // ==========================================

            screenVideoTrack.onended =
                async () => {

                    console.log(
                        "Screen share dihentikan"
                    );


                    if (!cameraStream) {
                        return;
                    }


                    const cameraVideoTrack =
                        cameraStream
                            .getVideoTracks()[0];

                    const cameraAudioTrack =
                        cameraStream
                            .getAudioTracks()[0];


                    if (!cameraVideoTrack) {
                        return;
                    }


                    currentStream =
                        cameraStream;


                    // ======================================
                    // KEMBALIKAN VIDEO KE KAMERA
                    // ======================================

                    for (
                        const peer of Object.values(
                            peerConnections
                        )
                    ) {

                        const videoSender =
                            peer.getSenders()
                                .find(
                                    (sender) =>
                                        sender.track &&
                                        sender.track.kind ===
                                            "video"
                                );


                        if (videoSender) {

                            try {

                                await videoSender.replaceTrack(
                                    cameraVideoTrack
                                );

                            } catch (error) {

                                console.error(
                                    "Camera video replace error:",
                                    error
                                );

                            }

                        }


                        // ==================================
                        // KEMBALIKAN AUDIO KE MICROPHONE
                        // ==================================

                        const audioSender =
                            peer.getSenders()
                                .find(
                                    (sender) =>
                                        sender.track &&
                                        sender.track.kind ===
                                            "audio"
                                );


                        if (
                            audioSender &&
                            cameraAudioTrack
                        ) {

                            try {

                                await audioSender.replaceTrack(
                                    cameraAudioTrack
                                );

                            } catch (error) {

                                console.error(
                                    "Camera audio replace error:",
                                    error
                                );

                            }

                        }

                    }


                    // ======================================
                    // KEMBALIKAN TAMPILAN HOST
                    // ======================================

                    liveVideo.srcObject =
                        cameraStream;


                    liveVideo.classList.remove(
                        "viewer-video",
                        "screen-share"
                    );

                    liveVideo.classList.add(
                        "host-camera"
                    );


                    videoPlaceholder.classList.add(
                        "hidden"
                    );


                    liveBadge.classList.add(
                        "active"
                    );


                    liveStatus.textContent =
                        "Status: Live kamera 🔴";


                    console.log(
                        "📷 Kembali ke kamera + microphone"
                    );

                };


        } catch (error) {

            console.error(
                "Share screen error:",
                error
            );


            liveStatus.textContent =
                "Share Screen dibatalkan.";

        }

    }
);

// =====================================================
// TOGGLE MICROPHONE
// =====================================================

toggleMicBtn.addEventListener(
    "click",
    () => {

        if (myRole !== "host") {
            return;
        }


        if (!cameraStream) {

            alert(
                "Mulai Live terlebih dahulu."
            );

            return;
        }


        const audioTracks =
            cameraStream.getAudioTracks();


        if (audioTracks.length === 0) {

            alert(
                "Microphone tidak tersedia."
            );

            return;
        }


        const audioTrack =
            audioTracks[0];


        audioTrack.enabled =
            !audioTrack.enabled;


        if (audioTrack.enabled) {

            toggleMicBtn.textContent =
                "🎙️ Mic ON";

        } else {

            toggleMicBtn.textContent =
                "🔇 Mic OFF";

        }


        console.log(
            "🎙️ Microphone:",
            audioTrack.enabled
                ? "ON"
                : "OFF"
        );

    }
);


// =====================================================
// TOGGLE CAMERA
// =====================================================

toggleCameraBtn.addEventListener(
    "click",
    () => {

        if (myRole !== "host") {
            return;
        }


        if (!cameraStream) {

            alert(
                "Kamera belum aktif."
            );

            return;
        }


        const videoTracks =
            cameraStream.getVideoTracks();


        if (videoTracks.length === 0) {

            alert(
                "Camera tidak tersedia."
            );

            return;
        }


        const cameraTrack =
            videoTracks[0];


        cameraTrack.enabled =
            !cameraTrack.enabled;


        if (cameraTrack.enabled) {

            toggleCameraBtn.textContent =
                "📹 Camera ON";

        } else {

            toggleCameraBtn.textContent =
                "📷 Camera OFF";

        }


        console.log(
            "📹 Camera:",
            cameraTrack.enabled
                ? "ON"
                : "OFF"
        );

    }
);


// =====================================================
// STOP LIVE
// =====================================================

stopLiveBtn.addEventListener(
    "click",
    () => {

        if (myRole !== "host") {
            return;
        }


        if (currentStream) {

            currentStream
                .getTracks()
                .forEach(
                    (track) => {
                        track.stop();
                    }
                );

        }


        if (
            cameraStream &&
            cameraStream !== currentStream
        ) {

            cameraStream
                .getTracks()
                .forEach(
                    (track) => {
                        track.stop();
                    }
                );

        }


        currentStream = null;
        cameraStream = null;


        toggleMicBtn.textContent =
            "🎙️ Mic ON";

        toggleCameraBtn.textContent =
            "📹 Camera ON";


        liveBadge.classList.remove(
            "active"
        );


        Object.values(
            peerConnections
        ).forEach(
            (peer) => {

                try {
                    peer.close();
                } catch (error) {
                    console.warn(
                        "Peer close error:",
                        error
                    );
                }

            }
        );


        peerConnections = {};
        pendingIceCandidates = {};
        waitingViewers = [];


        liveVideo.srcObject =
            null;


        liveVideo.classList.remove(
            "host-camera",
            "viewer-video",
            "screen-share"
        );


        videoPlaceholder.classList.remove(
            "hidden"
        );


        liveStatus.textContent =
            "Status: Live berhenti.";


        socket.emit(
            "live-stopped"
        );


        console.log(
            "⏹️ Live dihentikan"
        );

    }
);


// =====================================================
// FULLSCREEN
// =====================================================

fullscreenBtn.addEventListener(
    "click",
    async () => {

        try {

            if (!document.fullscreenElement) {

                await videoContainer
                    .requestFullscreen();

            } else {

                await document
                    .exitFullscreen();

            }

        } catch (error) {

            console.error(
                "Fullscreen error:",
                error
            );

        }

    }
);


// =====================================================
// CHAT - SEND
// =====================================================

function sendChatMessage() {

    const message =
        chatInput.value.trim();


    if (!message) {
        return;
    }


    socket.emit(
        "chat-message",
        {
            message:
                message,

            replyTo:
                replyingTo
                ? {
                    sender:
                        replyingTo.sender,

                    message:
                        replyingTo.message
                }
                : null
        }
    );


    chatInput.value = "";

    cancelReply();

    chatInput.focus();

}


// =====================================================
// SEND BUTTON
// =====================================================

sendChatBtn.addEventListener(
    "click",
    sendChatMessage
);


// =====================================================
// ENTER TO SEND
// =====================================================

chatInput.addEventListener(
    "keydown",
    (event) => {

        if (event.key === "Enter") {

            event.preventDefault();

            sendChatMessage();

        }

    }
);


// =====================================================
// START REPLY
// =====================================================

function startReply(messageData) {

    replyingTo = {

        sender:
            messageData.sender,

        message:
            messageData.message

    };


    showReplyPreview();

    chatInput.focus();

}


// =====================================================
// SHOW REPLY PREVIEW
// =====================================================

function showReplyPreview() {

    let replyPreview =
        document.getElementById(
            "replyPreview"
        );


    if (!replyPreview) {

        replyPreview =
            document.createElement("div");

        replyPreview.id =
            "replyPreview";

        replyPreview.className =
            "reply-preview";


        const chatInputContainer =
            document.querySelector(
                ".chat-input"
            );


        chatInputContainer
            .parentNode
            .insertBefore(
                replyPreview,
                chatInputContainer
            );

    }


    replyPreview.innerHTML = `
        <div class="reply-preview-content">
            <strong>
                ↩️ Membalas ${escapeHtml(replyingTo.sender)}
            </strong>

            <span>
                ${escapeHtml(replyingTo.message)}
            </span>
        </div>

        <button
            type="button"
            id="cancelReplyBtn"
            class="cancel-reply-btn"
        >
            ✕
        </button>
    `;


    replyPreview.style.display =
        "flex";


    const cancelReplyBtn =
        document.getElementById(
            "cancelReplyBtn"
        );


    cancelReplyBtn.onclick =
        cancelReply;

}


// =====================================================
// CANCEL REPLY
// =====================================================

function cancelReply() {

    replyingTo = null;


    const replyPreview =
        document.getElementById(
            "replyPreview"
        );


    if (replyPreview) {

        replyPreview.style.display =
            "none";

    }

}


// =====================================================
// ESCAPE HTML
// =====================================================

function escapeHtml(text) {

    const div =
        document.createElement("div");

    div.textContent =
        text || "";

    return div.innerHTML;

}


// =====================================================
// CHAT - RECEIVE
// =====================================================

socket.on(
    "chat-message",
    (data) => {

        const messageElement =
            document.createElement("div");


        messageElement.className =
            "chat-message";


        let html = "";


        // ==========================================
        // REPLY
        // ==========================================

        if (data.replyTo) {

            html += `
                <div class="message-reply">
                    <strong>
                        ↩️ ${escapeHtml(data.replyTo.sender)}
                    </strong>

                    <span>
                        ${escapeHtml(data.replyTo.message)}
                    </span>
                </div>
            `;

        }


        // ==========================================
        // MESSAGE
        // ==========================================

        html += `
            <div class="message-body">

                <div class="message-text">

                    <strong>
                        ${escapeHtml(data.sender)}
                    </strong>

                    <span>
                        ${escapeHtml(data.message)}
                    </span>

                </div>

                <div class="message-actions">

                    <button
                        type="button"
                        class="reply-message-btn"
                    >
                        ↩️ Balas
                    </button>

                    ${
                        myRole === "host"
                        ? `
                            <button
                                type="button"
                                class="pin-message-btn"
                            >
                                📌 Sematkan
                            </button>
                        `
                        : ""
                    }

                </div>

            </div>
        `;


        messageElement.innerHTML =
            html;


        // ==========================================
        // REPLY BUTTON
        // ==========================================

        const replyButton =
            messageElement.querySelector(
                ".reply-message-btn"
            );


        if (replyButton) {

            replyButton.addEventListener(
                "click",
                () => {

                    startReply(data);

                }
            );

        }


        // ==========================================
        // PIN BUTTON
        // ==========================================

        const pinButton =
            messageElement.querySelector(
                ".pin-message-btn"
            );


        if (pinButton) {

            pinButton.addEventListener(
                "click",
                () => {

                    socket.emit(
                        "pin-message",
                        {
                            sender:
                                data.sender,

                            message:
                                data.message
                        }
                    );

                }
            );

        }


        chatMessages.appendChild(
            messageElement
        );


        chatMessages.scrollTop =
            chatMessages.scrollHeight;

    }
);


// =====================================================
// PINNED MESSAGE
// =====================================================

socket.on(
    "pinned-message",
    (data) => {

        let pinnedContainer =
            document.getElementById(
                "pinnedMessage"
            );


        // ==========================================
        // UNPIN
        // ==========================================

        if (!data) {

            if (pinnedContainer) {
                pinnedContainer.remove();
            }

            return;

        }


        // ==========================================
        // CREATE CONTAINER
        // ==========================================

        if (!pinnedContainer) {

            pinnedContainer =
                document.createElement("div");

            pinnedContainer.id =
                "pinnedMessage";

            pinnedContainer.className =
                "pinned-message";


            chatMessages.parentNode
                .insertBefore(
                    pinnedContainer,
                    chatMessages
                );

        }


        // ==========================================
        // CONTENT
        // ==========================================

        pinnedContainer.innerHTML = `
            <div class="pinned-header">

                <span>
                    📌 Pesan Disematkan
                </span>

                ${
                    myRole === "host"
                    ? `
                        <button
                            type="button"
                            id="unpinMessageBtn"
                            class="unpin-message-btn"
                        >
                            ✕
                        </button>
                    `
                    : ""
                }

            </div>

            <div class="pinned-content">

                <strong>
                    ${escapeHtml(data.sender)}
                </strong>

                <span>
                    ${escapeHtml(data.message)}
                </span>

            </div>
        `;


        // ==========================================
        // UNPIN BUTTON
        // ==========================================

        const unpinButton =
            document.getElementById(
                "unpinMessageBtn"
            );


        if (unpinButton) {

            unpinButton.onclick =
                () => {

                    socket.emit(
                        "unpin-message"
                    );

                };

        }

    }
);


// =====================================================
// SOCKET CONNECT
// =====================================================

socket.on(
    "connect",
    () => {

        console.log(
            "✅ Socket terhubung:",
            socket.id
        );

    }
);


// =====================================================
// SOCKET DISCONNECT
// =====================================================

socket.on(
    "disconnect",
    (reason) => {

        console.warn(
            "⚠️ Socket terputus:",
            reason
        );


        if (myRole === "viewer") {

            liveStatus.textContent =
                "Status: Koneksi terputus, mencoba kembali... 🔄";

        }

    }
);


// =====================================================
// SOCKET RECONNECT
// =====================================================

socket.io.on(
    "reconnect",
    () => {

        console.log(
            "🔄 Socket berhasil reconnect:",
            socket.id
        );


        if (myRole === "viewer") {

            liveStatus.textContent =
                "Status: Menghubungkan kembali ke Live... 🔄";


            socket.emit(
                "viewer-ready"
            );

        }

    }
);


// =====================================================
// JUMLAH VIEWER
// =====================================================

socket.on(
    "viewer-count",
    (count) => {

        if (viewerCount) {

            viewerCount.textContent =
                count;

        }


        console.log(
            "👀 Jumlah viewer:",
            count
        );

    }
);


// =====================================================
// LIVE STATUS DARI SERVER
// =====================================================

socket.on(
    "live-status",
    async (data) => {

        if (myRole !== "viewer") {
            return;
        }


        // ==========================================
        // HOST LIVE
        // ==========================================

        if (data.live === true) {

            liveBadge.classList.add(
                "active"
            );


            liveStatus.textContent =
                "Status: Live 🔴";


            socket.emit(
                "viewer-ready"
            );

        }


        // ==========================================
        // LIVE SELESAI
        // ==========================================

        else {

            liveBadge.classList.remove(
                "active"
            );


            Object.values(
                peerConnections
            ).forEach(
                (peer) => {

                    try {
                        peer.close();
                    } catch (error) {}

                }
            );


            peerConnections = {};
            pendingIceCandidates = {};


            liveVideo.srcObject =
                null;


            liveVideo.classList.remove(
                "viewer-video",
                "host-camera",
                "screen-share"
            );


            videoPlaceholder.classList.remove(
                "hidden"
            );


            liveStatus.textContent =
                "Status: Live telah berakhir ⚫";


            console.log(
                "⚫ Live telah berakhir"
            );

        }

    }
);