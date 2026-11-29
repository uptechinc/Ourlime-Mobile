import { useRouter, type Href } from 'expo-router';
import type { StyleProp, ViewStyle } from 'react-native';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { useLearningFeatures, type LearningFeatureStates } from '@/lib/services/LearningFeatureService';

type LearningFeatureLinkProps = {
  feature: keyof LearningFeatureStates;
  href: Href;
  label: string;
  style?: StyleProp<ViewStyle>;
};

/** An entry button to a Round 3 screen, shown only while its server flag is on (nothing renders while off or loading). */
export default function LearningFeatureLink({ feature, href, label, style }: LearningFeatureLinkProps) {
  const features = useLearningFeatures();
  const router = useRouter();
  if (!features[feature]) return null;
  return <ELearningButton label={label} variant="secondary" onPress={() => router.push(href)} style={style} />;
}
