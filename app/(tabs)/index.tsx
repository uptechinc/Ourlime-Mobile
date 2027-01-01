import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from 'expo-router';
import { draftExpiryService } from '@/lib/services/DraftExpiryService';
import { AppState, Pressable, Text, View } from "react-native";
import { FeedPageSkeleton } from "@/components/home/FeedSkeletons";
import { SafeAreaView } from "react-native-safe-area-context";
import * as SplashScreen from 'expo-splash-screen';
import MiddleSection from "@/components/home/MiddleSection";
import AppHeader from "@/components/ui/AppHeader";
import CreatePostModal from "@/components/home/MiddleSection/MiddleSectionComponent/CreatePostModal";
import NotificationsModal from "@/components/home/NotificationsModal";
import { AuthService } from "@/lib/services/AuthService";
import { useProfileResource } from '@/lib/hooks/useProfileResource';
import PostUploadProgressBanner from '@/components/home/PostUploadProgressBanner';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useAppDrawer } from '@/lib/contexts/AppDrawerContext';
import IdentityVerificationModal from '@/components/jobs/IdentityVerificationModal';
import {
  POST_VERIFICATION_REQUIRED_MESSAGE,
  postAuthorizationService,
} from '@/lib/services/PostAuthorizationService';

const authService = AuthService.getInstance();

export default function FeedsScreen() {
  const { open: openDrawer } = useAppDrawer();
  const { colors } = useAppTheme();
  const [isCreatePostModalOpen, setIsCreatePostModalOpen] = useState(false);
  const [isNotificationsModalOpen, setIsNotificationsModalOpen] = useState(false);
  const [isVerificationModalOpen, setIsVerificationModalOpen] = useState(false);
  const currentUser = authService.getCurrentUser();
  const { resource: profileResource, refresh: refreshProfile } = useProfileResource({ kind: 'own', userId: currentUser?.uid ?? '' });
  const userProfile = profileResource.data?.profile ?? null;
  const profileError = profileResource.error?.message ?? null;

  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  // Drafts expire 7 days after creation: checked here (no Cloud Function) when the feed opens and whenever the app
  // returns to the foreground (the service runs it at most once a day).
  useEffect(() => {
    const uid = currentUser?.uid;
    if (!uid) return;
    void draftExpiryService.runOnFeedOpen(uid);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void draftExpiryService.runOnFeedOpen(uid);
    });
    return () => subscription.remove();
  }, [currentUser?.uid]);

  // Tapping a draft reminder lands here with ?drafts=post: open the composer on its drafts list.
  const router = useRouter();
  const { drafts: draftsParam } = useLocalSearchParams<{ drafts?: string }>();
  const [openComposerOnDrafts, setOpenComposerOnDrafts] = useState(false);
  useEffect(() => {
    if (draftsParam !== 'post' || !userProfile) return;
    setOpenComposerOnDrafts(true);
    setIsCreatePostModalOpen(true);
    router.setParams({ drafts: undefined });
  }, [draftsParam, router, userProfile]);

  const handleCreatePost = () => {
    if (!postAuthorizationService.canCreatePost(userProfile)) {
      setIsVerificationModalOpen(true);
      return;
    }
    setIsCreatePostModalOpen(true);
  };



  if (!userProfile) {
    if (!profileError) return <FeedPageSkeleton />;
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }} edges={['top', 'left', 'right']}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 }}>
          <Text style={{ color: colors.destructiveText, fontSize: 18, fontWeight: '700', textAlign: 'center' }}>Could not load your profile</Text>
          <Text style={{ marginTop: 8, color: colors.secondaryText, textAlign: 'center' }}>{profileError}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try loading your profile again"
            onPress={() => void refreshProfile(true)}
            style={{ marginTop: 20, minHeight: 44, paddingHorizontal: 24, borderRadius: 22, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text style={{ color: colors.text, fontWeight: '700' }}>Try again</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.canvas,
      }}
    >
      <AppHeader
        showLogo={true}
        logoType="both"
        onMenuPress={openDrawer}
        onNotificationPress={() => setIsNotificationsModalOpen(true)}
        profilePictureUrl={userProfile.profilePicture}
        profileUserId={userProfile.uid}
        profileFirstName={userProfile.firstName}
      />

      <SafeAreaView /* discipline-exempt safe-area-edges: the page header applies the top inset */ edges={['left', 'right']} style={{ flex: 1 }}>
        <PostUploadProgressBanner userId={userProfile.uid} />
        <MiddleSection
          userProfile={userProfile}
          onCreatePost={handleCreatePost}
        />
      </SafeAreaView>

      {isCreatePostModalOpen && (
        <CreatePostModal
          setTogglePostForm={(open) => {
            setIsCreatePostModalOpen(open);
            if (!open) setOpenComposerOnDrafts(false);
          }}
          initialShowDrafts={openComposerOnDrafts}
          userProfile={userProfile}
        />
      )}

      <NotificationsModal
        visible={isNotificationsModalOpen}
        onClose={() => setIsNotificationsModalOpen(false)}
      />
      <IdentityVerificationModal
        isOpen={isVerificationModalOpen}
        onClose={() => setIsVerificationModalOpen(false)}
        verificationStatus={userProfile.verificationStatus}
        message={POST_VERIFICATION_REQUIRED_MESSAGE}
      />

    </View>
  );
}
