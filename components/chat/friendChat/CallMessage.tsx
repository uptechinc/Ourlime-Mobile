import { Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { formatMessageTime } from '@/lib/messaging/chatMessageHelpers';
import { describeCall } from '@/lib/messaging/directMessages';
import type { FullMessage } from '@/lib/messaging/MessagingService';

type CallMessageProps = {
    msg: FullMessage;
    currentUserId: string;
    friendFirstName: string;
    onJoinCall: (type: 'audio' | 'video') => void;
    callActive: boolean;
};

/** A call in a 1:1 chat: the invite with its button, and afterwards what happened. */
export default function CallMessage({ msg, currentUserId, friendFirstName, onJoinCall, callActive }: CallMessageProps) {
    const { colors } = useAppTheme();
    const isOwn = msg.senderId === currentUserId;

    if (msg.message === '[SYS:CALL_ENDED]') {
        const wasMissed = !isOwn && (msg.callEvent?.endReason === 'missed' || msg.callEvent?.endReason === 'canceled');
        return (
            <View style={{ alignItems: 'center', marginVertical: 10, paddingHorizontal: 12 }}>
                <View style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: 'rgba(100,116,139,0.1)',
                    borderRadius: 20,
                    paddingHorizontal: 14,
                    paddingVertical: 6,
                    gap: 6,
                }}>
                    <Icon name={wasMissed ? 'phone-missed' : msg.callEvent?.callType === 'video' ? 'video' : 'phone'} size={12} color={wasMissed ? colors.destructiveText : colors.mutedText} />
                    <Text style={{ fontSize: 12, color: colors.mutedText, fontWeight: '500' }}>
                        {describeCall(msg.callEvent, isOwn)} · {formatMessageTime(msg.timestamp)}
                    </Text>
                </View>
            </View>
        );
    }

    const isVideo = msg.message === '[SYS:VIDEO_CALL_INVITE]';
    const isVoice = msg.message === '[SYS:VOICE_CALL_INVITE]';

    if (isVideo || isVoice) {
        return (
            <View style={{
                alignItems: isOwn ? 'flex-end' : 'flex-start',
                paddingHorizontal: 12,
                marginVertical: 4,
            }}>
                <View style={{
                    backgroundColor: isOwn ? '#10b981' : colors.elevated,
                    borderRadius: 16,
                    borderWidth: isOwn ? 0 : 1,
                    borderColor: colors.border,
                    padding: 16,
                    alignItems: 'center',
                    minWidth: 200,
                    maxWidth: 260,
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.07,
                    shadowRadius: 8,
                    elevation: 2,
                }}>
                    <View style={{
                        width: 56,
                        height: 56,
                        borderRadius: 28,
                        backgroundColor: isOwn ? 'rgba(255,255,255,0.2)' : '#f0fdf4',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: 10,
                    }}>
                        <Icon name={isVideo ? 'video' : 'phone'} size={24} color={isOwn ? '#ffffff' : '#10b981'} />
                    </View>

                    <Text style={{ fontSize: 15, fontWeight: '700', color: isOwn ? '#ffffff' : colors.text, textAlign: 'center', marginBottom: 4 }}>
                        {isOwn
                            ? `You started a ${isVideo ? 'video' : 'voice'} call`
                            : `${friendFirstName} is calling you...`}
                    </Text>

                    {callActive ? (
                        <>
                            {!isOwn ? (
                                <TouchableOpacity
                                    onPress={() => onJoinCall(isVideo ? 'video' : 'audio')}
                                    style={{
                                        marginTop: 10,
                                        backgroundColor: '#10b981',
                                        borderRadius: 12,
                                        paddingHorizontal: 24,
                                        paddingVertical: 10,
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 8,
                                    }}
                                >
                                    <Icon name={isVideo ? 'video' : 'phone'} size={16} color="#ffffff" />
                                    <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 14 }}>Join Call</Text>
                                </TouchableOpacity>
                            ) : (
                                <TouchableOpacity
                                    onPress={() => onJoinCall(isVideo ? 'video' : 'audio')}
                                    style={{
                                        marginTop: 10,
                                        backgroundColor: 'rgba(255,255,255,0.2)',
                                        borderRadius: 12,
                                        paddingHorizontal: 24,
                                        paddingVertical: 10,
                                        borderWidth: 1,
                                        borderColor: 'rgba(255,255,255,0.35)',
                                    }}
                                >
                                    <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 14 }}>Rejoin Call</Text>
                                </TouchableOpacity>
                            )}
                        </>
                    ) : (
                        <View style={{
                            marginTop: 10,
                            backgroundColor: isOwn ? 'rgba(255,255,255,0.15)' : 'rgba(100,116,139,0.1)',
                            borderRadius: 12,
                            paddingHorizontal: 20,
                            paddingVertical: 9,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                        }}>
                            <Icon name="phone-off" size={14} color={isOwn ? 'rgba(255,255,255,0.7)' : '#94a3b8'} />
                            <Text style={{ color: isOwn ? 'rgba(255,255,255,0.8)' : '#94a3b8', fontSize: 13, fontWeight: '600' }}>
                                Call Ended
                            </Text>
                        </View>
                    )}
                </View>
            </View>
        );
    }

    return null;
}
