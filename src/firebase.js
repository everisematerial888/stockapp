import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyBUOCPJ2fIjnNeLhvpxne4yNHws_m1amqY',
  authDomain: 'everise-stock-system.firebaseapp.com',
  projectId: 'everise-stock-system',
  storageBucket: 'everise-stock-system.firebasestorage.app',
  messagingSenderId: '1062183135527',
  appId: '1:1062183135527:web:a60ac99dbf32126c8ee102',
};

const app = initializeApp(firebaseConfig);
// 導出 db 讓 App.tsx 可以使用
export const db = getFirestore(app);
