import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import Modal from '@/components/ui/AppModal';
import { Ionicons } from '@expo/vector-icons';
import { termsPolicyDocument } from '@/lib/policies/approvedPolicyDocuments';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import PolicySectionContent from '@/components/policies/PolicySectionContent';
import SwipeDismissSurface from '@/components/ui/SwipeDismissSurface';

type TermsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onAccept?: () => void;
};

export default function TermsModal({ isOpen, onClose, onAccept }: TermsModalProps) {
  const { colors } = useAppTheme();
  if (!isOpen) return null;

  const handleAccept = () => {
    onAccept?.();
    onClose();
  };

  return (
    <Modal visible={isOpen} transparent animationType="none" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center', padding: 16 }}>
        <SwipeDismissSurface visible={isOpen} onDismiss={onClose} handleColor="#475569" accessibilityLabel="Swipe down to close terms" style={{ width: '100%', maxWidth: 540, maxHeight: '85%', backgroundColor: '#090d16', borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', padding: 24, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20 }}>
          {/* Header */}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)', paddingBottom: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name="document-text" size={24} color="#10b981" />
              <Text style={{ fontSize: 20, fontWeight: '800', color: '#ffffff' }}>Terms and Conditions</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={{ padding: 6, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)' }}>
              <Ionicons name="close" size={20} color="#94a3b8" />
            </TouchableOpacity>
          </View>

          {/* Content */}
          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator>
            <Text style={{ fontSize: 13, color: '#10b981', fontWeight: '700', marginBottom: 12 }}>Effective date: {termsPolicyDocument.effectiveDate}</Text>
            {termsPolicyDocument.sections.map(section => (
              <View key={section.title} style={{ gap: 8, marginBottom: 16 }}>
                <Text accessibilityRole="header" style={{ color: '#ffffff', fontSize: 16, fontWeight: '700' }}>{section.number} {section.title}</Text>
                <PolicySectionContent section={section} colors={{ ...colors, secondaryText: '#cbd5e1' }} />
              </View>
            ))}
          </ScrollView>

          {/* Footer Buttons */}
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)' }}>
            <TouchableOpacity onPress={onClose} style={{ flex: 1, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', alignItems: 'center' }}>
              <Text style={{ color: '#94a3b8', fontWeight: '700', fontSize: 15 }}>Close</Text>
            </TouchableOpacity>
            {onAccept && (
              <TouchableOpacity onPress={handleAccept} style={{ flex: 1, paddingVertical: 12, borderRadius: 12, backgroundColor: '#10b981', alignItems: 'center' }}>
                <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 15 }}>Accept Terms</Text>
              </TouchableOpacity>
            )}
          </View>
        </SwipeDismissSurface>
      </View>
    </Modal>
  );
}
