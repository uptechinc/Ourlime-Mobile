import type { AccountMode } from '@/lib/helpers/accountMode';
import type { Href } from 'expo-router';
import type { ReactNode } from 'react';
import type { AppNavigationSection } from '@/lib/navigation/AppNavigation';
export type ChatButtonState = {
    isMobile: boolean;
};

// Menu-related types
export type MenuItem = {
    id: string;
    title: string;
    icon: string;
    route?: Href;
    onPress?: () => void;
    badge?: string | number;
    isDivider?: boolean;
    section?: AppNavigationSection;
};

export type MenuUserProfile = {
    name: string;
    email: string;
    avatar?: string;
    firstName?: string;
    lastName?: string;
    userName?: string;
    profilePicture?: string | null;
    /** Student or Regular; null for staff accounts without a mode. */
    accountMode?: AccountMode | null;
};

export type AppDrawerState = 'closed' | 'opening' | 'open' | 'closing';

export type SlideOutMenuProps = {
    state: AppDrawerState;
    onClose: () => void;
    onOpened: () => void;
    onClosed: () => void;
    menuItems: MenuItem[];
    userProfile?: MenuUserProfile;
};

export type PageHeaderProps = {
    title: string;
    showBackButton?: boolean;
    onBackPress?: () => void;
    backgroundColor?: string;
    borderBottomColor?: string;
    rightComponent?: ReactNode;
}

// Message-related types
export * from './message';
