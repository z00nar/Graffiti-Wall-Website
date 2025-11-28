import { initializeApp } from 'firebase/app';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "graffitiwall-9e870.firebaseapp.com",
  databaseURL: "https://graffitiwall-9e870-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "graffitiwall-9e870",
  storageBucket: "graffitiwall-9e870.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);