// SERVER.JS - Backend pour SOS Alert
// Déployer sur Glitch.com ou Railway.app

const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');

const app = express();
const server = http.createServer(app);

// Configuration CORS pour permettre les connexions depuis Netlify
const io = socketIo(server, {
  cors: {
    origin: "*", // En production, remplacez par votre URL Netlify
    methods: ["GET", "POST"]
  }
});

app.use(cors());
app.use(express.json());

// Stockage en mémoire des alertes actives
let activeAlerts = [];
let connectedUsers = new Map();

// Page d'accueil pour vérifier que le serveur fonctionne
app.get('/', (req, res) => {
  res.json({ 
    status: 'SOS Alert Backend actif',
    connectedUsers: connectedUsers.size,
    activeAlerts: activeAlerts.length,
    timestamp: new Date().toISOString()
  });
});

// WebSocket : Connexion d'un utilisateur
io.on('connection', (socket) => {
  console.log('✅ Nouvel utilisateur connecté:', socket.id);

  // Enregistrer l'utilisateur
  socket.on('register-user', (userData) => {
    connectedUsers.set(socket.id, {
      ...userData,
      socketId: socket.id,
      connectedAt: Date.now()
    });
    
    console.log(`👤 Utilisateur enregistré: ${userData.userName} (${userData.isVolunteer ? 'Volontaire' : 'Standard'})`);
    
    // Envoyer la liste des alertes actives
    socket.emit('active-alerts', activeAlerts);
    
    // Notifier tous les clients du nombre d'utilisateurs connectés
    io.emit('users-count', connectedUsers.size);
  });

  // Recevoir une nouvelle alerte
  socket.on('send-alert', (alertData) => {
    console.log('🚨 NOUVELLE ALERTE REÇUE:', alertData);
    
    const alert = {
      ...alertData,
      id: 'alert-' + Date.now() + '-' + Math.random().toString(36).substr(2, 9),
      senderId: socket.id,
      timestamp: Date.now(),
      status: 'active'
    };
    
    activeAlerts.push(alert);
    
    // Calculer les volontaires à proximité (simulation)
    const nearbyVolunteers = Array.from(connectedUsers.values()).filter(user => {
      if (!user.isVolunteer) return false;
      if (user.socketId === socket.id) return false;
      
      // Simulation : tous les volontaires reçoivent l'alerte
      // En production, calculer la vraie distance GPS
      return true;
    });

    console.log(`📢 Envoi de l'alerte à ${nearbyVolunteers.length} volontaires`);
    
    // Envoyer l'alerte à tous les volontaires
    nearbyVolunteers.forEach(volunteer => {
      io.to(volunteer.socketId).emit('incoming-alert', {
        ...alert,
        distance: (Math.random() * 1.8 + 0.2).toFixed(1) // Distance simulée
      });
    });
    
    // Confirmer l'envoi à l'émetteur
    socket.emit('alert-sent-confirmation', {
      alertId: alert.id,
      volunteersNotified: nearbyVolunteers.length
    });
    
    // Broadcast à tous les clients pour statistiques
    io.emit('new-alert-broadcast', {
      alertId: alert.id,
      service: alert.service,
      timestamp: alert.timestamp
    });
  });

  // Réponse d'un volontaire à une alerte
  socket.on('respond-to-alert', (responseData) => {
    const { alertId, response, volunteerInfo } = responseData;
    
    console.log(`👍 Réponse à l'alerte ${alertId}: ${response}`);
    
    // Trouver l'alerte
    const alert = activeAlerts.find(a => a.id === alertId);
    if (alert) {
      // Notifier l'émetteur de l'alerte
      io.to(alert.senderId).emit('volunteer-response', {
        alertId,
        response,
        volunteer: volunteerInfo,
        timestamp: Date.now()
      });
    }
  });

  // Annulation d'une alerte
  socket.on('cancel-alert', (alertId) => {
    console.log('❌ Annulation alerte:', alertId);
    
    activeAlerts = activeAlerts.filter(a => a.id !== alertId);
    
    // Notifier tous les clients
    io.emit('alert-cancelled', { alertId });
  });

  // Mise à jour de la position GPS
  socket.on('update-position', (position) => {
    const user = connectedUsers.get(socket.id);
    if (user) {
      user.position = position;
      user.lastPositionUpdate = Date.now();
      connectedUsers.set(socket.id, user);
    }
  });

  // Déconnexion
  socket.on('disconnect', () => {
    console.log('❌ Utilisateur déconnecté:', socket.id);
    connectedUsers.delete(socket.id);
    io.emit('users-count', connectedUsers.size);
  });
});

// Nettoyage des alertes anciennes (toutes les 5 minutes)
setInterval(() => {
  const now = Date.now();
  const fiveMinutesAgo = now - (5 * 60 * 1000);
  
  const before = activeAlerts.length;
  activeAlerts = activeAlerts.filter(alert => alert.timestamp > fiveMinutesAgo);
  const removed = before - activeAlerts.length;
  
  if (removed > 0) {
    console.log(`🧹 Nettoyage: ${removed} alerte(s) expirée(s) supprimée(s)`);
  }
}, 5 * 60 * 1000);

// Démarrage du serveur
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`🚀 Serveur SOS Alert démarré sur le port ${PORT}`);
  console.log(`🌐 WebSocket prêt pour les connexions`);
});

// Gestion des erreurs
process.on('uncaughtException', (error) => {
  console.error('❌ Erreur non gérée:', error);
});

process.on('unhandledRejection', (error) => {
  console.error('❌ Promise rejetée:', error);
});