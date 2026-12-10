// Hosts that proxy Firebase's sign-in handler (/__/auth/*, see vercel.json).
// On these, the Google sign-in popup shows our own domain instead of
// hard-75-socials.firebaseapp.com. Each must also be an authorised redirect
// URI (https://<host>/__/auth/handler) on the OAuth client in Google Cloud.
const ownAuthHosts = ['allayday.vercel.app'];

const host = typeof location === 'undefined' ? '' : location.hostname;

export const environment = {
  production: false,
  firebase: {
    apiKey: 'AIzaSyDz3RdyNzTPn3DXWrjht2UWhwMt52HBTu0',
    authDomain: ownAuthHosts.includes(host) ? host : 'hard-75-socials.firebaseapp.com',
    projectId: 'hard-75-socials',
    storageBucket: 'hard-75-socials.firebasestorage.app',
    messagingSenderId: '786202172194',
    appId: '1:786202172194:web:e4b493614f1e4219b0637b',
    measurementId: 'G-82MHQN8PL7',
  },
};
