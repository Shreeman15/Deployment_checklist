
//Copy

// firebase.js — Firebase initialization
// Uses Firebase compat SDK (v9 compat) to match existing setup
 
const firebaseConfig = {
  apiKey: "AIzaSyANb63DmZ-1-PWGmqQzePKBXH__jlVW7Ms",
  authDomain: "checklist-788a0.firebaseapp.com",
  projectId: "checklist-788a0",
  storageBucket: "checklist-788a0.firebasestorage.app",
  messagingSenderId: "300245088446",
  appId: "1:300245088446:web:ec6c92fbb47f93cebc06ef",
  measurementId: "G-2HMNG6GYK4"
};
 
firebase.initializeApp(firebaseConfig);
 
// Export db reference for use in app.js
//const db = firebase.firestore();
window.db = firebase.firestore();