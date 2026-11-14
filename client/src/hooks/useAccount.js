import { useCallback, useEffect, useState } from 'react'
import { auth, authMessage, watchAccount } from '../services/firebase.js'
import { request } from '../services/api.js'

export function useAccount() {
  const [account, setAccount] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(Boolean(auth))
  const [error, setError] = useState('')

  const refresh = useCallback(async (current = auth?.currentUser, forceToken = false) => {
    if (!current) return
    setError('')
    try {
      if (forceToken) {
        await current.reload()
        await current.getIdToken(true)
      }
      const next = await request('/me', { account: current })
      const googleProfile = current.providerData.find(
        provider => provider.providerId === 'google.com'
      )
      const googlePhotoURL = googleProfile ? googleProfile.photoURL || current.photoURL : null
      if (auth.currentUser?.uid === current.uid) {
        setProfile({
          ...next,
          signInMethods: [
            ...(googleProfile ? ['Google'] : []),
            ...(current.providerData.some(provider => provider.providerId === 'password') ? ['Email and password'] : []),
          ],
          googlePhotoURL,
          photoURL: next.photoURL || googlePhotoURL,
        })
      }
    } catch (error) {
      if (auth.currentUser?.uid === current.uid) setError(authMessage(error))
    }
  }, [])

  useEffect(() => {
    if (!auth) return
    return watchAccount(async current => {
      setAccount(current)
      setProfile(null)
      setError('')
      if (current) {
        setLoading(true)
        await refresh(current)
      }
      setLoading(false)
    })
  }, [refresh])

  return { account, profile, loading, error, refresh }
}
