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
        // const wsUrl = 'wss://your-app.deno.dev'; // Production URL
        const wsUrl = 'ws://localhost:8080'; // Local development
        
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
                updateConnectionStatus('disconnected');
                
                // Attempt reconnection
                if (this.reconnectAttempts < this.maxReconnectAttempts) {
                    setTimeout(() => {
                        this.reconnectAttempts++;
                        this.connect(roomId, playerData);
                    }, this.reconnectDelay * this.reconnectAttempts);
                }
            };

            this.socket.onerror = (error) => {
                console.error('WebSocket error:', error);
                updateConnectionStatus('disconnected');
            };
        } catch (error) {
            console.error('Failed to connect:', error);
        }
    }

    joinRoom(roomId, playerData) {
        this.roomId = roomId;
        this.playerId = playerData.id || Date.now().toString();
        this.isHost = playerData.isHost || false;
        
        const message = {
            type: 'join',
            roomId: roomId,
            player: {
                id: this.playerId,
                name: playerData.name,
                phone: playerData.phone,
                stake: playerData.stake,
                isHost: this.isHost
            }
        };
        
        this.send(message);
        
        // Update UI
        document.getElementById('roomDisplay').textContent = `ቦታ: ${roomId}`;
        document.getElementById('playersCount').textContent = '1';
    }

    sendNumberCall(number) {
        const message = {
            type: 'call',
            roomId: this.roomId,
            number: number,
            playerId: this.playerId
        };
        
        this.send(message);
    }

    announceWin(winData) {
        const message = {
            type: 'win',
            roomId: this.roomId,
            playerId: this.playerId,
            winData: winData
        };
        
        this.send(message);
    }

    send(message) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            this.socket.send(JSON.stringify(message));
        } else {
            console.error('WebSocket not connected');
        }
    }

    handleMessage(data) {
        try {
            const message = JSON.parse(data);
            
            switch (message.type) {
                case 'player_joined':
                    updatePlayersList(message.players);
                    break;
                    
                case 'number_called':
                    handleCalledNumber(message.number, message.caller);
                    break;
                    
                case 'win_announced':
                    showWinnerNotification(message.winner, message.winData);
                    break;
                    
                case 'game_started':
                    startGameFromServer(message.gameType);
                    break;
                    
                case 'game_state':
                    updateGameState(message.state);
                    break;
                    
                case 'error':
                    showNotification(message.message, false);
                    break;
                    
                default:
                    console.log('Unknown message type:', message.type);
            }
        } catch (error) {
            console.error('Error parsing message:', error);
        }
    }

    disconnect() {
        if (this.socket) {
            this.socket.close();
        }
    }
}

// Initialize WebSocket connection
let bingoWS = null;

// Connection status indicator
function updateConnectionStatus(status) {
    const indicator = document.getElementById('connectionStatus');
    indicator.className = `connection-status ${status}`;
    
    // Show connection message
    if (status === 'connected') {
        showNotification('ተገናኝተዋል ✓', false, 2000);
    } else if (status === 'disconnected') {
        showNotification('ግንኙነት ተቋርጧል. እንደገና እየተሞከረ ነው...', false, 3000);
    }
}

// Update players list
function updatePlayersList(players) {
    const count = players.length;
    document.getElementById('playersCount').textContent = count;
    
    // Update members modal if open
    const membersList = document.getElementById('membersList');
    if (membersList) {
        membersList.innerHTML = '';
        players.forEach((player, index) => {
            const row = document.createElement('tr');
            row.className = 'member-row';
            row.innerHTML = `
                <td>${index + 1}</td>
                <td class="member-name">${player.name}</td>
                <td>${player.phone}</td>
                <td class="member-paid">${player.isHost ? '🏠' : '✓'}</td>
                <td>${player.stake} ብር</td>
                <td>${player.balance || 0} ብር</td>
            `;
            membersList.appendChild(row);
        });
    }
}

// Handle called number from server
function handleCalledNumber(number, caller) {
    if (!gameState.gameActive) return;
    
    // Add to called numbers
    if (gameState.currentNumber) {
        moveNumberToBar(gameState.currentNumber);
    }
    
    gameState.currentNumber = number;
    document.getElementById('currentNumberDisplay').textContent = number;
    
    // Play sound
    const audio = document.getElementById('callAudio');
    audio.currentTime = 0;
    audio.play().catch(() => {});
    
    // Mark number on board if exists
    const cell = document.querySelector(`[data-number="${parseInt(number)}"]`);
    if (cell && !cell.classList.contains('marked')) {
        toggleMark(cell, parseInt(number));
    }
}

// Show winner notification from server
function showWinnerNotification(winner, winData) {
    document.getElementById('winnerName').textContent = winner.name;
    document.getElementById('winPattern').textContent = winData.pattern;
    document.getElementById('displayWinAmount').textContent = `${winData.amount.toLocaleString()} ብር`;
    document.getElementById('winnerNotification').style.display = 'block';
    
    // Play win sound
    const audio = document.getElementById('winAudio');
    audio.currentTime = 0;
    audio.play().catch(() => {});
    
    // Stop calling if we're the host
    if (gameState.isCalling) {
        toggleCalling();
    }
}

// Start game from server
function startGameFromServer(gameType) {
    if (gameType !== gameState.gameType) {
        gameState.gameType = gameType;
        generateGameBoard();
    }
    
    startNewGame();
}

// Update game state
function updateGameState(state) {
    gameState.calledNumbers = state.calledNumbers || [];
    gameState.calledNumbersDisplay = state.displayNumbers || [];
    updateCalledNumbersDisplay();
}

// Modify existing functions for WebSocket integration

// In confirmRegistration function, add:
function confirmRegistration() {
    const name = document.getElementById('playerName').value;
    const phone = document.getElementById('playerPhone').value;
    const stake = document.getElementById('playerStake').value;
    const board = document.getElementById('boardSelect').value;
    
    const incomplete = !name || !phone || !stake || !board || gameState.payment === 0;
    
    if (incomplete) {
        showNotification('መረጃዎች ሙሉ አይደሉም። በዚህ ሁኔታ መቀጠል ይፈልጋሉ?', true);
        return;
    }
    
    gameState.playerName = name;
    gameState.playerPhone = phone;
    gameState.stake = parseInt(stake);
    gameState.boardId = board;
    
    // Initialize WebSocket connection
    bingoWS = new BingoWebSocket();
    
    // Generate room ID from game type and board
    const roomId = `${gameState.gameType}-${board}`;
    
    // Join room
    bingoWS.connect(roomId, {
        id: Date.now().toString(),
        name: name,
        phone: phone,
        stake: gameState.stake,
        isHost: false // First player to create room becomes host
    });
    
    showPage(3);
}

// Modify callNextNumber to use WebSocket
function callNextNumber() {
    if (!gameState.gameActive || !gameState.isCalling || !bingoWS) return;
    
    const type = boardTypes.find(t => t.id === gameState.gameType);
    let number;
    
    do {
        number = Math.floor(Math.random() * type.range) + 1;
    } while (gameState.calledNumbers.includes(number));
    
    gameState.calledNumbers.push(number);
    
    let displayText = number.toString();
    
    if (gameState.gameType === '75ball' || gameState.gameType === '50ball' || gameState.gameType === 'pattern') {
        const letters = 'BINGO';
        let columnSize, columnIndex;
        
        if (gameState.gameType === '75ball' || gameState.gameType === 'pattern') {
            columnSize = 15;
            columnIndex = Math.floor((number - 1) / columnSize);
        } else {
            columnSize = 10;
            columnIndex = Math.floor((number - 1) / columnSize);
        }
        
        columnIndex = Math.min(columnIndex, 4);
        const letter = letters[columnIndex];
        displayText = `${letter}-${number}`;
    }
    
    // Send to server
    bingoWS.sendNumberCall(displayText);
    
    // Update local display
    if (gameState.currentNumber) {
        moveNumberToBar(gameState.currentNumber);
    }
    
    gameState.currentNumber = displayText;
    document.getElementById('currentNumberDisplay').textContent = displayText;
    
    const audio = document.getElementById('callAudio');
    audio.currentTime = 0;
    audio.play().catch(() => {});
}

// Modify announceWin to use WebSocket
function announceWin() {
    if (!gameState.gameActive || !bingoWS) return;
    
    const win = calculateWin();
    if (win) {
        const winAmount = calculatePotentialWin(gameState.stake);
        
        // Send win announcement to server
        bingoWS.announceWin({
            pattern: win.pattern,
            amount: winAmount,
            playerName: gameState.playerName
        });
        
        // Local notification
        document.getElementById('winnerName').textContent = gameState.playerName;
        document.getElementById('winPattern').textContent = gameState.winConditions[win.pattern] || win.pattern;
        document.getElementById('displayWinAmount').textContent = `${winAmount.toLocaleString()} ብር`;
        document.getElementById('winnerNotification').style.display = 'block';
        
        gameState.totalWon += winAmount;
        
        const audio = document.getElementById('winAudio');
        audio.currentTime = 0;
        audio.play().catch(() => {});
        
        stopCalling();
    } else {
        showNotification('አሸናፊ ንድፍ አልተጠናቀቀም። እባክዎ ይቆጥሩ!', false);
    }
}

// Add connection UI elements to HTML
function addConnectionUI() {
    // Add to the top of the page
    const connectionUI = `
        <div id="connectionStatus" class="connection-status disconnected"></div>
        <div id="roomDisplay" class="room-info amharic-text" style="display: none;">
            <span id="roomName">ቦታ: </span> | 
            <span id="playersCount">0</span> ተጫዋቾች
        </div>
    `;
    
    document.querySelector('.main-container').insertAdjacentHTML('afterbegin', connectionUI);
}

// Initialize connection UI when page loads
window.addEventListener('DOMContentLoaded', () => {
    init();
    addConnectionUI();
});