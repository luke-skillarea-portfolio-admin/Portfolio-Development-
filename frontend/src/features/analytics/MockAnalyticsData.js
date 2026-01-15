// Mock data for admin analytics dashboard

export const analyticsStats = {
    totalUsers: 1247,
    totalTalents: 342,
    totalAgencies: 89,
    totalCollabs: 156,
    totalGroups: 67,
    totalReports: 23,
    totalPayouts: 89,
    totalPayoutAmount: 125750.00
};

export const payoutsData = [
    {
        id: 1,
        talentName: "Alex Rivera",
        talentAvatar: "⬛",
        referralCount: 5,
        amount: 2500.00,
        date: "2026-01-10",
        status: "completed"
    },
    {
        id: 2,
        talentName: "Jordan Lee",
        talentAvatar: "⬛",
        referralCount: 3,
        amount: 1500.00,
        date: "2026-01-09",
        status: "completed"
    },
    {
        id: 3,
        talentName: "Sam Taylor",
        talentAvatar: "⬛",
        referralCount: 8,
        amount: 4000.00,
        date: "2026-01-08",
        status: "completed"
    },
    {
        id: 4,
        talentName: "Morgan Blake",
        talentAvatar: "⬛",
        referralCount: 2,
        amount: 1000.00,
        date: "2026-01-08",
        status: "pending"
    },
    {
        id: 5,
        talentName: "Casey Williams",
        talentAvatar: "⬛",
        referralCount: 6,
        amount: 3000.00,
        date: "2026-01-07",
        status: "completed"
    },
    {
        id: 6,
        talentName: "Riley Quinn",
        talentAvatar: "⬛",
        referralCount: 4,
        amount: 2000.00,
        date: "2026-01-06",
        status: "completed"
    },
    {
        id: 7,
        talentName: "Avery Morgan",
        talentAvatar: "⬛",
        referralCount: 1,
        amount: 500.00,
        date: "2026-01-05",
        status: "completed"
    },
    {
        id: 8,
        talentName: "Dakota Chen",
        talentAvatar: "⬛",
        referralCount: 7,
        amount: 3500.00,
        date: "2026-01-04",
        status: "completed"
    }
];

export const notificationsData = [
    {
        id: 1,
        type: "new_talent",
        message: "Nova joined as a Travel creator",
        timestamp: "2026-01-11T10:30:00",
        read: false
    },
    {
        id: 2,
        type: "payout",
        message: "Payout of $2,500 processed for Alex Rivera",
        timestamp: "2026-01-11T09:15:00",
        read: false
    },
    {
        id: 3,
        type: "new_agency",
        message: "Creative Studios Agency registered",
        timestamp: "2026-01-11T08:45:00",
        read: false
    },
    {
        id: 4,
        type: "new_talent",
        message: "Kai joined as a Cooking creator",
        timestamp: "2026-01-10T16:20:00",
        read: true
    },
    {
        id: 5,
        type: "payout",
        message: "Payout of $1,500 processed for Jordan Lee",
        timestamp: "2026-01-10T14:30:00",
        read: true
    },
    {
        id: 6,
        type: "new_talent",
        message: "Mila joined as a Cats creator",
        timestamp: "2026-01-10T11:00:00",
        read: true
    },
    {
        id: 7,
        type: "new_agency",
        message: "Digital Media Corp registered",
        timestamp: "2026-01-09T15:45:00",
        read: true
    },
    {
        id: 8,
        type: "payout",
        message: "Payout of $4,000 processed for Sam Taylor",
        timestamp: "2026-01-09T10:20:00",
        read: true
    }
];

export const referralEarnings = {
    zeroReferrals: {
        count: 145,
        talents: [
            { id: 1, name: "Emma Stone", joined: "2026-01-05" },
            { id: 2, name: "Liam Brown", joined: "2026-01-04" },
            { id: 3, name: "Olivia Davis", joined: "2026-01-03" },
            { id: 4, name: "Noah Wilson", joined: "2026-01-02" },
            { id: 5, name: "Ava Martinez", joined: "2026-01-01" }
        ]
    },
    oneReferral: {
        count: 98,
        talents: [
            { id: 6, name: "Ethan Garcia", referrals: 1, earnings: 500.00 },
            { id: 7, name: "Sophia Rodriguez", referrals: 1, earnings: 500.00 },
            { id: 8, name: "Mason Lopez", referrals: 1, earnings: 500.00 },
            { id: 9, name: "Isabella Hill", referrals: 1, earnings: 500.00 },
            { id: 10, name: "Lucas Scott", referrals: 1, earnings: 500.00 }
        ]
    },
    twoReferrals: {
        count: 56,
        talents: [
            { id: 11, name: "Mia Green", referrals: 2, earnings: 1000.00 },
            { id: 12, name: "Jackson Adams", referrals: 2, earnings: 1000.00 },
            { id: 13, name: "Charlotte Baker", referrals: 2, earnings: 1000.00 },
            { id: 14, name: "Aiden Hall", referrals: 2, earnings: 1000.00 },
            { id: 15, name: "Amelia Rivera", referrals: 2, earnings: 1000.00 }
        ]
    },
    threePlusReferrals: {
        count: 43,
        talents: [
            { id: 16, name: "Alex Rivera", referrals: 5, earnings: 2500.00 },
            { id: 17, name: "Sam Taylor", referrals: 8, earnings: 4000.00 },
            { id: 18, name: "Dakota Chen", referrals: 7, earnings: 3500.00 },
            { id: 19, name: "Casey Williams", referrals: 6, earnings: 3000.00 },
            { id: 20, name: "Riley Quinn", referrals: 4, earnings: 2000.00 }
        ]
    }
};
