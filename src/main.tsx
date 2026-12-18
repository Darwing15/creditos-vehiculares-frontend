import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import App from './App.tsx'
import { useAuthStore } from './stores/authStore'

const queryClient = new QueryClient()
const unsubscribeAuth = useAuthStore.subscribe((state, previous) => {
  /** Un cambio de perfil puede cambiar la sucursal o los permisos efectivos. */
  if (state.user !== previous.user) queryClient.clear()
})
import.meta.hot?.dispose(unsubscribeAuth)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)
