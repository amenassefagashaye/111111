// Deno WebSocket Bingo Server
const rooms = new Map();

Deno.serve({
  port: 8080,
  handler: (req) => {
    if (req.headers.get("upgrade") != "websocket") {
      return new Response("WebSocket required", { status: 400 });
    }
    
    const { socket, response } = Deno.upgradeWebSocket(req);
    
    let currentRoom = null;
    let player = null;
    
    socket.onopen = () => {
      console.log("WebSocket connection established");
    };
    
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        
        switch (message.type) {
          case 'join':
            handleJoin(socket, message);
            break;
            
          case 'call':
            handleCall(message);
            break;
            
          case 'win':
            handleWin(message);
            break;
            
          case 'start':
            handleStart(message);
            break;
            
          default:
            socket.send(JSON.stringify({
              type: 'error',
              message: 'Unknown message type'
            }));
        }
      } catch (error) {
        console.error('Error processing message:', error);
        socket.send(JSON.stringify({
          type: 'error',
          message: 'Invalid message format'
        }));
      }
    };
    
    socket.onclose = () => {
      console.log("WebSocket connection closed");
      if (currentRoom && player) {
        leaveRoom(currentRoom, player.id);
      }
    };
    
    socket.onerror = (error) => {
      console.error("WebSocket error:", error);
    };
    
    function handleJoin(socket, message) {
      const { roomId, player: playerData } = message;
      
      // Get or create room
      if (!rooms.has(roomId)) {
        rooms.set(roomId, {
          players: new Map(),
          host: playerData.id,
          gameState: {
            calledNumbers: [],
            gameActive: false,
            gameType: null
          }
        });
        playerData.isHost = true;
      }
      
      const room = rooms.get(roomId);
      
      // Check if player already exists
      if (room.players.has(playerData.id)) {
        socket.send(JSON.stringify({
          type: 'error',
          message: 'Player already in room'
        }));
        return;
      }
      
      // Add player to room
      player = {
        ...playerData,
        socket: socket,
        joinedAt: Date.now(),
        balance: playerData.stake || 0
      };
      
      room.players.set(playerData.id, player);
      currentRoom = roomId;
      
      // Notify player of successful join
      socket.send(JSON.stringify({
        type: 'joined',
        roomId: roomId,
        playerId: playerData.id,
        isHost: playerData.isHost || false,
        gameState: room.gameState
      }));
      
      // Broadcast to other players in room
      broadcastToRoom(roomId, playerData.id, {
        type: 'player_joined',
        player: {
          id: playerData.id,
          name: playerData.name,
          phone: playerData.phone,
          stake: playerData.stake,
          isHost: playerData.isHost || false
        },
        players: Array.from(room.players.values()).map(p => ({
          id: p.id,
          name: p.name,
          phone: p.phone,
          stake: p.stake,
          isHost: p.isHost,
          balance: p.balance
        }))
      });
      
      console.log(`Player ${playerData.name} joined room ${roomId}`);
    }
    
    function handleCall(message) {
      const { roomId, number, playerId } = message;
      const room = rooms.get(roomId);
      
      if (!room) return;
      
      // Update game state
      room.gameState.calledNumbers.push(number);
      
      // Broadcast to all players in room except sender
      broadcastToRoom(roomId, playerId, {
        type: 'number_called',
        number: number,
        caller: playerId,
        calledNumbers: room.gameState.calledNumbers
      });
    }
    
    function handleWin(message) {
      const { roomId, playerId, winData } = message;
      const room = rooms.get(roomId);
      
      if (!room) return;
      
      const winner = room.players.get(playerId);
      if (!winner) return;
      
      // Update winner's balance
      winner.balance += winData.amount;
      winner.wins = (winner.wins || 0) + 1;
      
      // Broadcast win announcement
      broadcastToRoom(roomId, null, {
        type: 'win_announced',
        winner: {
          id: playerId,
          name: winner.name,
          wins: winner.wins
        },
        winData: winData,
        players: Array.from(room.players.values()).map(p => ({
          id: p.id,
          name: p.name,
          balance: p.balance
        }))
      });
      
      // Reset game for next round
      setTimeout(() => {
        room.gameState.calledNumbers = [];
        room.gameState.gameActive = false;
        
        broadcastToRoom(roomId, null, {
          type: 'game_reset',
          message: 'አዲስ ጨዋታ ይጀምራል...'
        });
      }, 10000);
    }
    
    function handleStart(message) {
      const { roomId, gameType, playerId } = message;
      const room = rooms.get(roomId);
      
      if (!room || room.host !== playerId) return;
      
      room.gameState.gameActive = true;
      room.gameState.gameType = gameType;
      room.gameState.calledNumbers = [];
      
      broadcastToRoom(roomId, null, {
        type: 'game_started',
        gameType: gameType,
        host: playerId
      });
    }
    
    function leaveRoom(roomId, playerId) {
      const room = rooms.get(roomId);
      if (!room) return;
      
      room.players.delete(playerId);
      
      // If host left, assign new host
      if (room.host === playerId && room.players.size > 0) {
        const newHost = Array.from(room.players.values())[0];
        room.host = newHost.id;
        newHost.isHost = true;
        
        // Notify new host
        if (newHost.socket.readyState === WebSocket.OPEN) {
          newHost.socket.send(JSON.stringify({
            type: 'host_promoted',
            message: 'አሁን የጨዋታው አስተባባሪ ሆነዋል'
          }));
        }
      }
      
      // Broadcast player left
      broadcastToRoom(roomId, playerId, {
        type: 'player_left',
        playerId: playerId,
        players: Array.from(room.players.values()).map(p => ({
          id: p.id,
          name: p.name
        }))
      });
      
      // Clean up empty rooms
      if (room.players.size === 0) {
        rooms.delete(roomId);
        console.log(`Room ${roomId} deleted (empty)`);
      }
    }
    
    function broadcastToRoom(roomId, excludePlayerId, message) {
      const room = rooms.get(roomId);
      if (!room) return;
      
      room.players.forEach((player) => {
        if (player.id !== excludePlayerId && player.socket.readyState === WebSocket.OPEN) {
          player.socket.send(JSON.stringify(message));
        }
      });
    }
    
    return response;
  },
});

console.log("Bingo WebSocket server running on ws://localhost:8080");