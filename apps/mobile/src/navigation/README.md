# Navigation Directory

This directory contains the navigators of the Firstline mobile app.

## Structure

```
navigation/
├── MainNavigator.tsx          # Root tab navigation with all app screens, deep linking
├── HomeStackNavigator.tsx     # Home tab stack (home screen, create patient)
├── PatientStackNavigator.tsx  # Dashboard tab stack (patient dashboard, patient chart)
├── AdminStackNavigator.tsx    # Admin tab stack (admin dashboard, PowerSync test)
├── ProfileStackNavigator.tsx  # Profile tab stack (profile, settings screens such as try dictation)
├── DEPENDENCIES.md            # Package notes
└── README.md                  # This file
```

There is no barrel file: import each navigator from its own file.

## Overview

The app uses React Navigation with the following structure:
- **Tab Navigator** (Main): Home, Messages, Notifications, Dashboard, Profile, Admin (conditional)
- **Stack Navigators**: Home, Dashboard (patients), Profile and Admin each have their own stack

## Main Navigator

The `MainNavigator` is the root tab navigation that contains all main app screens.

### Tabs
1. **Home** - Main dashboard/home screen (`HomeStackNavigator`)
2. **Messages** - Patient messages and conversations
3. **Notifications** - System notifications
4. **Dashboard** - Patient dashboard and patient chart (`PatientStackNavigator`)
5. **Profile** - User profile and settings (`ProfileStackNavigator`)
6. **Admin** - Admin dashboard (only visible to admin users, `AdminStackNavigator`)

### Usage

```typescript
import { MainNavigator } from './navigation/MainNavigator';

<MainNavigator user={currentUser} onLogout={handleLogout} />
```

## Admin Navigation

### Admin Stack Navigator

The `AdminStackNavigator` manages the admin screens. It reads the user from `useAuth()` and
shows an "Access Denied" screen when `user.isAdmin` is not `true`.

#### Screens
- **AdminDashboard** - Main admin dashboard with all sections (optional `initialSection` param)
- **PowerSyncTest** - PowerSync diagnostics

### Admin Tab Visibility

The admin tab is **conditionally rendered** based on the user's admin status:

```typescript
// Admin tab only shows if user.isAdmin === true
{user.isAdmin && (
  <Tab.Screen
    name="Admin"
    component={AdminWrapper}
    options={{
      tabBarLabel: 'Admin',
      tabBarIcon: ({ color, size }) => <Shield size={size} color={color} />,
    }}
  />
)}
```

## Deep Linking

Deep linking is configured on the `NavigationContainer` in `MainNavigator.tsx`:

```typescript
linking={{
  prefixes: ['firstline://', 'https://firstline.care'],
  // firstline://go/<id> notice links are handled by GoLinkService and
  // firstline://connect links by AppLinkHost (App.tsx).
  filter: url => !isGoLink(url) && !isHandledAppLink(url),
  config: {
    screens: {
      Home: 'home',
      Messages: 'messages',
      Notifications: 'notifications',
      Dashboard: {
        path: 'dashboard',
        screens: {
          PatientDashboard: 'patients',
          PatientChart: 'patient/:patientId',
        },
      },
      Profile: 'profile',
      ...(user.isAdmin && { Admin: 'admin' }),
    },
  },
}}
```

### Testing Deep Links

#### iOS Simulator
```bash
xcrun simctl openurl booted "firstline://dashboard/patients"
```

#### Android Emulator
```bash
adb shell am start -W -a android.intent.action.VIEW -d "firstline://dashboard/patients"
```

## Role-Based Access Control

1. **User Object**: The `SessionUser` type includes an `isAdmin` boolean field
2. **Tab Visibility**: Admin tab only renders if `user.isAdmin === true`
3. **Navigator Check**: `AdminStackNavigator` checks `isAdmin` again
4. **Access Denied**: Non-admin users see an access denied screen

### Adding New Admin Screens

1. **Create the screen component**
   ```typescript
   // screens/admin/NewAdminScreen.tsx
   export default function NewAdminScreen() {
     return <View>...</View>;
   }
   ```

2. **Add to AdminStackParamList type**
   ```typescript
   export type AdminStackParamList = {
     AdminDashboard: { initialSection?: string } | undefined;
     PowerSyncTest: undefined;
     NewAdminScreen: { id: string }; // Add this
   };
   ```

3. **Add screen to AdminStackNavigator**
   ```typescript
   <Stack.Screen
     name="NewAdminScreen"
     component={NewAdminScreen}
     options={{ title: 'New Admin Screen' }}
   />
   ```

Most admin features are sections of the admin dashboard rather than separate screens: see
`src/components/admin/sections/`.

## Session User Type

The `SessionUser` interface (exported from `MainNavigator.tsx`) defines the user object structure:

```typescript
interface SessionUser {
  id: string;
  email: string;
  accountType: 'Doctor' | 'Triage';
  firstName: string;
  lastName: string;
  city: string;
  countries: string[];
  languages: string[];
  doctorSpecialty?: string[];
  image?: string;
  isAdmin: boolean;           // ← Admin flag
  dob?: string | Date;
  gender?: 'Male' | 'Female';
  token?: string;
  userSettings?: string;
  userNotifications?: string;
  userMessages?: string;
  authorized?: boolean;       // Authorization status (WaitingRoom)
}
```

## Troubleshooting

### Admin tab not visible
- Check: `user.isAdmin === true`
- Check: User object is properly passed to `MainNavigator`
- Check: No console errors in React Navigation

### Access denied screen shows for admin
- Check: `user.isAdmin` is boolean `true`, not string `"true"`
- Check: `useAuth()` has a signed-in user when the Admin tab mounts

### Deep linking not working
- Check: URL scheme registered in iOS Info.plist and Android AndroidManifest.xml
- Check: Linking config matches URL structure
- Check: The URL is not a go/connect link (those are filtered out and handled elsewhere)

### Navigation errors
- Check: All screen names match in navigator and type definitions
- Check: React Navigation packages are properly installed

## Dependencies

Required packages:
- `@react-navigation/native`
- `@react-navigation/bottom-tabs`
- `@react-navigation/stack`
- `react-native-safe-area-context`
- `react-native-screens`
- `react-native-gesture-handler`
- `lucide-react-native` (for icons)

## Related Documentation

- **Admin Dashboard Docs**: `docs/mobile/admin-dashboard/`
- **Navigation Docs**: React Navigation official docs
