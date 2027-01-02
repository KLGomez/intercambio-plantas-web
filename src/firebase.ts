import type { Identity, User } from './account'
import { modules } from './sdk.js'

export async function firebaseIdentity(): Promise<Identity> {
  const { VITE_FIREBASE_API_KEY: apiKey, VITE_FIREBASE_AUTH_DOMAIN: authDomain,
    VITE_FIREBASE_PROJECT_ID: projectId, VITE_FIREBASE_APP_ID: appId } = import.meta.env
  if (!apiKey || !authDomain || !projectId || !appId) throw Error('Falta configurar Firebase.')
  const [app, sdk] = await Promise.all(modules.map(url => import(/* @vite-ignore */ url)))
  const auth = sdk.getAuth(app.initializeApp({ apiKey, authDomain, projectId, appId }))
  return {
    current: () => auth.currentUser as User | null,
    watch: listener => sdk.onAuthStateChanged(auth, listener),
    login: provider => sdk.signInWithPopup(auth, provider === 'google'
      ? new sdk.GoogleAuthProvider() : new sdk.FacebookAuthProvider()),
    logout: () => sdk.signOut(auth)
  }
}
