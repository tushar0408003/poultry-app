import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axios from 'axios';
import { StatusBar } from 'expo-status-bar';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppLock } from './src/auth/AppLock';
import { AuthProvider } from './src/auth/AuthContext';
import { ToastProvider } from './src/components/Toast';
import { RootNavigator } from './src/navigation/RootNavigator';

// Coming back to the app reloads what is on screen if it is older than staleTime (entries from another phone).
AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Don't retry client errors (validation, not found, unauthorised).
      retry: (count, error) => {
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        if (status && status >= 400 && status < 500) return false;
        return count < 2;
      },
    },
  },
});

export default function App() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style="dark" />
          <AppLock>
            <ToastProvider>
              <RootNavigator />
            </ToastProvider>
          </AppLock>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
