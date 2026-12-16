export type PolicyItem = {
    kind: 'paragraph' | 'list-item';
    text: string;
};

export type PolicySection = {
    number: string;
    title: string;
    items: PolicyItem[];
};

export type PolicyDocument = {
    id: string;
    title: string;
    effectiveDate: string;
    lastUpdated: string;
    sections: PolicySection[];
};

export { childSafetyPolicyDocument } from './approvedPolicyDocuments';
