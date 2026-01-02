// WebSocket Connection Manager 
class BingoWebSocket {
    constructor() {
        this.socket = null;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
        this.reconnectDelay = 3000;
        this.roomId = null;
        this.playerId = null;
        this.isHost = false;
    }

    connect(roomId = null, playerData = null) {
        // For Deno Deploy, use your deployed URL
        const wsUrl = 'wss://ameng-gogs-111111-88.deno.dev/'; // Production URL
        
        try {
            this.socket = new WebSocket(wsUrl);
            
            this.socket.onopen = () => {
                console.log('WebSocket connected');
                this.reconnectAttempts = 0;
                updateConnectionStatus('connected');
                
                // Join room if roomId provided
                if (roomId && playerData) {
                    this.joinRoom(roomId, playerData);
                }
            };

            this.socket.onmessage = (event) => {
                this.handleMessage(event.data);
            };

            this.socket.onclose = () => {
                console.log('WebSocket disconnected');
                // handle reconnect logic here if needed
            };
        } catch (err) {
            console.error('WebSocket connection failed:', err);
        }
    }

    // ... other methods like joinRoom, handleMessage
}
