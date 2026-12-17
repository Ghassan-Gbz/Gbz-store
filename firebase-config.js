// ============================================================================
// GBZ Admin (PRIVATE) — config. Keep this repository private or run it locally
// (VS Code Live Server / `python -m http.server 5500`).
//
// 1) firebaseConfig: the SAME public web keys used by the storefront.
// 2) OWNER_UID: the exact UID of Ghassan Bin Zia's account
//    (Firebase Console > Authentication > Users > "User UID").
//    It MUST equal the UID hard-coded in firestore.rules (isOwner()).
//    Tip: sign in once with OWNER_UID left as a placeholder — the console will
//    display your UID so you can copy it.
// 3) PUBLIC_SITE_URL: the public storefront URL (used for sitemap generation).
// ============================================================================
export const firebaseConfig = {
  apiKey: "AIzaSyCoJfkKqSLH0lImstS_DDwudgjzxRprX0A",
  authDomain: "gbz-store-c266d.firebaseapp.com",
  projectId: "gbz-store-c266d",
  storageBucket: "gbz-store-c266d.firebasestorage.app",
  messagingSenderId: "874799509668",
  appId: "1:874799509668:web:8e89171b4ab5f41c627631",
  measurementId: "G-G5S2RFRTLH"
};

export const OWNER_UID = "XG40VZio6qWLCeGlVhqb4CFQJmv1";

export const PUBLIC_SITE_URL = "https://Ghassan-Gbz.github.io/";
