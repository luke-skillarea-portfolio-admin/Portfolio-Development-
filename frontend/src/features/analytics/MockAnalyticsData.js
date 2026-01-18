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

export const reportsData = [
    {
        id: 1,
        reporter: "Alex Rivera",
        reported: "Sam Taylor",
        note: "Inappropriate content in video",
        date: "2026-01-14T14:00:00"
    },
    {
        id: 2,
        reporter: "Jordan Lee",
        reported: "Mila",
        note: "Spam account",
        date: "2026-01-13T10:30:00"
    },
    {
        id: 3,
        reporter: "Casey Williams",
        reported: "Kai",
        note: "Harassment in comments",
        date: "2026-01-12T18:00:00"
    },
    {
        id: 4,
        reporter: "Morgan Blake",
        reported: "Nova",
        note: "Copyright violation",
        date: "2026-01-11T09:00:00"
    },
    {
        id: 5,
        reporter: "Riley Quinn",
        reported: "Jules",
        note: "Fake profile",
        date: "2026-01-10T15:00:00"
    },
    {
        id: 6,
        reporter: "Avery Morgan",
        reported: "Rowan",
        note: "Misleading content",
        date: "2026-01-09T12:00:00"
    }
];

export const profileReportCount = 23;
