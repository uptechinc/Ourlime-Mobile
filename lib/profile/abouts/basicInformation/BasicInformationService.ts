// lib/profile/abouts/basicInformation/BasicInformationService.ts

import { db } from '@/lib/firebaseConfig';
import { doc, updateDoc, Timestamp } from 'firebase/firestore';
import { usernameService } from '@/lib/services/UsernameService';

type UpdateBasicInfoData = {
    firstName: string;
    lastName: string;
    userName: string;
    country: string;
};

export class BasicInformationService {
    private static instance: BasicInformationService;
    private readonly db;

    private constructor() {
        this.db = db;
    }

    public static getInstance(): BasicInformationService {
        if (!BasicInformationService.instance) {
            BasicInformationService.instance = new BasicInformationService();
        }
        return BasicInformationService.instance;
    }

    async checkUsernameAvailability(userName: string, currentUserId: string): Promise<boolean> {
        // Exact spelling, like the website: "ron", "Ron" and "RON" are different names; only an identical one is taken.
        return usernameService.isAvailable(userName, currentUserId);
    }

    async updateBasicInfo(userId: string, data: UpdateBasicInfoData) {
        // Saves the username first, through the website; throws when another member has it.
        const { userName, ...otherData } = data;
        await usernameService.claim(userId, userName);

        const userRef = doc(this.db, 'users', userId);
        await updateDoc(userRef, {
            ...otherData,
            updatedAt: Timestamp.now()
        });

        return { success: true };
    }
}

export const basicInformationService = BasicInformationService.getInstance();
