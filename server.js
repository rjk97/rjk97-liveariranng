const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname)));


// =====================================================
// DATA SERVER
// =====================================================

let hostId = null;
let isLive = false;

// Menyimpan nama setiap user
const users = {};

// Menyimpan ID semua viewer
const viewers = new Set();

// Pesan yang sedang disematkan
let pinnedMessage = null;


// =====================================================
// SOCKET CONNECTION
// =====================================================

io.on("connection", (socket) => {

    console.log(
        "User connected:",
        socket.id
    );


    // =================================================
    // KIRIM STATUS LIVE TERKINI
    // =================================================

    socket.emit("live-status", {
        live: isLive
    });


    // =================================================
    // KIRIM PINNED MESSAGE TERKINI
    // =================================================

    if (pinnedMessage) {

        socket.emit(
            "pinned-message",
            pinnedMessage
        );

    }


    // =================================================
    // HOST / VIEWER
    // =================================================

    if (!hostId) {

        hostId = socket.id;

        users[socket.id] = "Host";

        socket.emit(
            "role",
            "host"
        );

        console.log(
            "HOST:",
            socket.id
        );

    } else {

        socket.emit(
            "role",
            "viewer"
        );

        viewers.add(
            socket.id
        );

        console.log(
            "VIEWER:",
            socket.id
        );

        console.log(
            "Jumlah viewer:",
            viewers.size
        );


        io.emit(
            "viewer-count",
            viewers.size
        );


        io.to(hostId).emit(
            "viewer-ready",
            socket.id
        );

    }


    // =================================================
    // VIEWER READY / RECONNECT
    // =================================================

    socket.on(
        "viewer-ready",
        () => {

            if (socket.id === hostId) {
                return;
            }

            if (!hostId) {
                return;
            }


            viewers.add(
                socket.id
            );


            console.log(
                "Viewer ready/reconnect:",
                socket.id
            );


            io.emit(
                "viewer-count",
                viewers.size
            );


            io.to(hostId).emit(
                "viewer-ready",
                socket.id
            );

        }
    );


    // =================================================
    // SET NAMA
    // =================================================

    socket.on(
        "set-name",
        (name) => {

            if (
                typeof name !==
                "string"
            ) {
                return;
            }


            name =
                name
                    .trim()
                    .slice(0, 30);


            if (!name) {
                return;
            }


            if (
                socket.id === hostId
            ) {

                users[socket.id] =
                    "Host";

            } else {

                users[socket.id] =
                    name;

            }


            socket.emit(
                "name-set",
                users[socket.id]
            );

        }
    );


    // =================================================
    // WEBRTC OFFER
    // =================================================

    socket.on(
        "offer",
        ({ viewerId, offer }) => {

            if (
                socket.id !== hostId
            ) {
                return;
            }


            io.to(viewerId).emit(
                "offer",
                {
                    hostId:
                        socket.id,

                    offer:
                        offer
                }
            );

        }
    );


    // =================================================
    // WEBRTC ANSWER
    // =================================================

    socket.on(
        "answer",
        ({ hostId, answer }) => {

            io.to(hostId).emit(
                "answer",
                {
                    viewerId:
                        socket.id,

                    answer:
                        answer
                }
            );

        }
    );


    // =================================================
    // ICE CANDIDATE
    // =================================================

    socket.on(
        "ice-candidate",
        ({ targetId, candidate }) => {

            if (
                !targetId ||
                !candidate
            ) {
                return;
            }


            io.to(targetId).emit(
                "ice-candidate",
                {
                    senderId:
                        socket.id,

                    candidate:
                        candidate
                }
            );

        }
    );


    // =================================================
    // LIVE STATUS - START
    // =================================================

    socket.on(
        "live-started",
        () => {

            if (
                socket.id !== hostId
            ) {
                return;
            }


            isLive = true;


            console.log(
                "🔴 LIVE DIMULAI"
            );


            io.emit(
                "live-status",
                {
                    live: true
                }
            );

        }
    );


    // =================================================
    // LIVE STATUS - STOP
    // =================================================

    socket.on(
        "live-stopped",
        () => {

            if (
                socket.id !== hostId
            ) {
                return;
            }


            isLive = false;


            console.log(
                "⏹️ LIVE DIHENTIKAN"
            );


            io.emit(
                "live-status",
                {
                    live: false
                }
            );

        }
    );


    // =================================================
    // LIVE CHAT
    // =================================================

    socket.on(
        "chat-message",
        (data) => {

            if (
                !data ||
                typeof data !== "object"
            ) {
                return;
            }


            // ==========================================
            // BERSIHKAN PESAN
            // ==========================================

            const message =
                String(
                    data.message || ""
                )
                    .trim()
                    .slice(0, 200);


            if (!message) {
                return;
            }


            // ==========================================
            // TENTUKAN PENGIRIM
            // ==========================================

            let sender;


            if (
                socket.id === hostId
            ) {

                sender =
                    "Host";

            } else {

                sender =
                    users[socket.id] ||
                    "Viewer";

            }


            // ==========================================
            // REPLY
            // ==========================================

            let replyTo = null;


            if (
                data.replyTo &&
                typeof data.replyTo === "object"
            ) {

                replyTo = {

                    sender:
                        String(
                            data.replyTo.sender || ""
                        )
                            .slice(0, 30),

                    message:
                        String(
                            data.replyTo.message || ""
                        )
                            .slice(0, 200)

                };

            }


            // ==========================================
            // DATA PESAN
            // ==========================================

            const chatData = {

                id:
                    `${Date.now()}-${socket.id}`,

                sender:
                    sender,

                message:
                    message,

                replyTo:
                    replyTo

            };


            console.log(
                `${sender}: ${message}`
            );


            // ==========================================
            // KIRIM KE SEMUA USER
            // ==========================================

            io.emit(
                "chat-message",
                chatData
            );

        }
    );


    // =================================================
    // PIN MESSAGE
    // =================================================

    socket.on(
        "pin-message",
        (data) => {

            // Hanya Host
            if (
                socket.id !== hostId
            ) {
                return;
            }


            if (
                !data ||
                typeof data !== "object"
            ) {
                return;
            }


            const message =
                String(
                    data.message || ""
                )
                    .trim()
                    .slice(0, 200);


            const sender =
                String(
                    data.sender || ""
                )
                    .trim()
                    .slice(0, 30);


            if (!message || !sender) {
                return;
            }


            pinnedMessage = {

                id:
                    data.id ||
                    `${Date.now()}`,

                sender:
                    sender,

                message:
                    message

            };


            console.log(
                "📌 Pesan disematkan:",
                pinnedMessage
            );


            // Kirim ke semua user
            io.emit(
                "pinned-message",
                pinnedMessage
            );

        }
    );


    // =================================================
    // UNPIN MESSAGE
    // =================================================

    socket.on(
        "unpin-message",
        () => {

            // Hanya Host
            if (
                socket.id !== hostId
            ) {
                return;
            }


            pinnedMessage =
                null;


            console.log(
                "📌 Pesan dilepas dari sematan"
            );


            // Beritahu semua user
            io.emit(
                "pinned-message",
                null
            );

        }
    );


    // =================================================
    // DISCONNECT
    // =================================================

    socket.on(
        "disconnect",
        () => {

            console.log(
                "User disconnected:",
                socket.id
            );


            delete users[
                socket.id
            ];


            viewers.delete(
                socket.id
            );


            // =========================================
            // JIKA HOST YANG KELUAR
            // =========================================

            if (
                socket.id === hostId
            ) {

                hostId = null;

                isLive = false;

                pinnedMessage = null;


                console.log(
                    "Host disconnected"
                );


                viewers.clear();


                io.emit(
                    "live-status",
                    {
                        live: false
                    }
                );


                // Hapus pesan sematan
                io.emit(
                    "pinned-message",
                    null
                );

            }


            // =========================================
            // JUMLAH VIEWER
            // =========================================

            console.log(
                "Jumlah viewer sekarang:",
                viewers.size
            );


            io.emit(
                "viewer-count",
                viewers.size
            );

        }
    );

});


// =====================================================
// START SERVER
// =====================================================

server.listen(
    PORT,
    () => {

        console.log(
            `RJK97 Live server berjalan di http://localhost:${PORT}`
        );

    }
);