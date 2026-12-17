import { useNavigate } from "react-router";
import { GameResult, GeneralFacts, LowestScoreAllTimeData, RankedGoOutsLeaderboardEntry, RankedHighestSingleHandScoreLeaderboardEntry, RankedLeaderboardEntry, MIN_WIN_STREAK_LENGTH, WinStreakLeaderboardEntry, getGameHistoryData, validateGameResult } from "./GameResults";
import { useEffect, useRef, useState } from "react";
import copyTextToClipboard from 'copy-text-to-clipboard';
import { Bar, Line } from 'react-chartjs-2';
import {
    Chart as ChartJS,
    LineElement,
    BarElement,
    CategoryScale,
    LinearScale,
    TimeScale,
    PointElement,
    Tooltip,
    Legend,
} from "chart.js";
import "chartjs-adapter-date-fns";
import localforage from "localforage";

ChartJS.register(LineElement, BarElement, CategoryScale, TimeScale, LinearScale, PointElement, Tooltip, Legend);

export const AppTitle = "5 👑 Companion";

const FUN_FACTS = [
    { id: "general", label: "General" },
    { id: "games-played-trend", label: "Games Played Trend" },
    { id: "wl-leaderboard", label: "W/L Leaderboard" },
    { id: "win-streak-leaderboard", label: "Win Streak Leaderboard" },
    { id: "avg-score-leaderboard", label: "Avg Score Leaderboard" },
    { id: "go-outs-leaderboard", label: '"Go Outs" Leaderboard' },
    { id: "game-durations", label: "Game Durations" },
    { id: "worst-hands", label: "Worst Hands" },
    { id: "lowest-score", label: "Lowest Score" },
    { id: "score-distribution", label: "Score Distribution" },
    { id: "games-by-month", label: "Games by Month" },
    { id: "all-games", label: "All Games" },
] as const;

type FunFactId = typeof FUN_FACTS[number]["id"];

const normalizeFunFactIds = (stored: unknown, defaults: FunFactId[]): FunFactId[] => {
    const validIds = new Set<string>(FUN_FACTS.map(fact => fact.id));
    const savedIds = Array.isArray(stored)
        ? stored.filter((id): id is FunFactId => typeof id === "string" && validIds.has(id))
        : [];
    return [
        ...new Set(savedIds),
        ...defaults.filter(id => !savedIds.includes(id)),
    ];
};

interface HomeProps {
    leaderboardData: RankedLeaderboardEntry[];
    winStreakLeaderboardData: WinStreakLeaderboardEntry[];
    setTitle: (t: string) => void;
    generalFacts: GeneralFacts;
    goOutsLeaderboardData: RankedGoOutsLeaderboardEntry[];
    highestSingleHandScoreLeaderboardData: RankedHighestSingleHandScoreLeaderboardEntry[]; // Updated name
    gameDurationData: any; // : - (
    gamesByMonthData: Array<[string, number]>;
    allGames: { date: string, players: string, result: GameResult }[];
    addNewGameResult: (r: GameResult, e: string) => void;
    emailForSaving: string;
    lowestScoreAllTimeData: LowestScoreAllTimeData;
    gamesPlayedTrendChartData: any;
    scoreDistributionData: any;
    avgScoreLeaderboardData: any;
    statRangeLookback: string;
};

export const Home: React.FC<HomeProps> = ({
    leaderboardData
    , winStreakLeaderboardData
    , setTitle
    , generalFacts
    , goOutsLeaderboardData
    , highestSingleHandScoreLeaderboardData // Updated name
    , gameDurationData
    // , gamesByMonthData
    , allGames
    , addNewGameResult
    , emailForSaving
    , lowestScoreAllTimeData
    , gamesPlayedTrendChartData
    , scoreDistributionData
    , avgScoreLeaderboardData
    , statRangeLookback
}) => {

    const [showCopyPasteButtons, setShowCopyPasteButtons] = useState(false);
    const copiedModalRef = useRef<HTMLDialogElement | null>(null);
    const pasteModalRef = useRef<HTMLDialogElement | null>(null);
    const winStreakModalRef = useRef<HTMLDialogElement | null>(null);
    const [clickedPlayer, setClickedPlayer] = useState<string | null>(null);
    const [highlightedPlayer, setHighlightedPlayer] = useState<string | null>(null);
    const [selectedWinStreak, setSelectedWinStreak] = useState<{
        player: string;
        type: "longest" | "current";
        games: GameResult[];
        endedBy?: GameResult;
    } | null>(null);

    const showWinStreakDetails = (
        entry: WinStreakLeaderboardEntry,
        type: "longest" | "current",
    ) => {
        setSelectedWinStreak({
            player: entry.player,
            type,
            games: entry[type],
            endedBy: type === "longest" ? entry.longestEndedBy : undefined,
        });
        winStreakModalRef.current?.showModal();
    };
    const [funFactsNavOpen, setFunFactsNavOpen] = useState(false);
    const [hiddenFunFacts, setHiddenFunFacts] = useState<FunFactId[]>([]);
    const [funFactsOrder, setFunFactsOrder] = useState<FunFactId[]>(
        FUN_FACTS.map(fact => fact.id)
    );
    const [funFactsLoaded, setFunFactsLoaded] = useState(false);
    const [restoredFunFact, setRestoredFunFact] = useState<FunFactId | null>(null);

    const toggleHighlight = (player: string) => setHighlightedPlayer(
        highlightedPlayer === player ? null : player
    );

    // Translucent warning color reads as yellow, but stays soft in dark mode...
    const highlightStyle = (player: string): React.CSSProperties | undefined => highlightedPlayer === player
        ? { backgroundColor: 'color-mix(in srgb, var(--color-warning) 25%, transparent)' }
        : undefined
    ;

    const highlightChip = () => (
        highlightedPlayer !== null
            ? (
                <button
                    className="btn btn-ghost btn-xs opacity-70 ml-3 self-start"
                    title="Clear highlight"
                    onClick={() => setHighlightedPlayer(null)}
                >
                    Highlighting: {highlightedPlayer} — tap to cancel ✕
                </button>
            )
            : (
                <span className="badge badge-ghost badge-sm font-normal ml-3 self-start">
                    Tap row to highlight
                </span>
            )
    );

    useEffect(
        () => setTitle(AppTitle)
        , []
    );

    // Use a react hook for button navigation...
    const nav = useNavigate();

    useEffect(() => {
        let ignore = false;
        const loadFunFactPreferences = async () => {
            try {
                const [savedHidden, savedOrder] = await Promise.all([
                    localforage.getItem<unknown>("hiddenFunFacts"),
                    localforage.getItem<unknown>("funFactsOrder"),
                ]);
                if (!ignore) {
                    setHiddenFunFacts(normalizeFunFactIds(savedHidden, []));
                    setFunFactsOrder(normalizeFunFactIds(
                        savedOrder,
                        FUN_FACTS.map(fact => fact.id),
                    ));
                }
            } catch (error) {
                console.error("Failed to load fun fact preferences.", error);
            } finally {
                if (!ignore) {
                    setFunFactsLoaded(true);
                }
            }
        };
        void loadFunFactPreferences();
        return () => {
            ignore = true;
        };
    }, []);

    useEffect(() => {
        if (!funFactsLoaded) return;
        void Promise.all([
            localforage.setItem("hiddenFunFacts", hiddenFunFacts),
            localforage.setItem("funFactsOrder", funFactsOrder),
        ]).catch(error => {
            console.error("Failed to save fun fact preferences.", error);
        });
    }, [funFactsLoaded, hiddenFunFacts, funFactsOrder]);

    const scrollToFunFactsSection = (id: string) => {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
        setFunFactsNavOpen(false);
    };

    useEffect(() => {
        if (!restoredFunFact || hiddenFunFacts.includes(restoredFunFact)) return;
        document.getElementById(restoredFunFact)?.scrollIntoView({ behavior: "smooth", block: "start" });
        setFunFactsNavOpen(false);
        setRestoredFunFact(null);
    }, [restoredFunFact, hiddenFunFacts]);

    const hideFunFact = (id: FunFactId) => {
        setHiddenFunFacts(current => current.includes(id) ? current : [...current, id]);
    };

    const showFunFact = (id: FunFactId) => {
        setHiddenFunFacts(current => current.filter(hiddenId => hiddenId !== id));
        setRestoredFunFact(id);
    };

    const moveFunFact = (id: FunFactId, delta: -1 | 1) => {
        setFunFactsOrder(current => {
            const visibleIds = current.filter(factId => !hiddenFunFacts.includes(factId));
            const index = visibleIds.indexOf(id);
            const nextIndex = index + delta;
            if (index < 0 || nextIndex < 0 || nextIndex >= visibleIds.length) return current;
            [visibleIds[index], visibleIds[nextIndex]] = [visibleIds[nextIndex], visibleIds[index]];
            let visibleIndex = 0;
            return current.map(factId => hiddenFunFacts.includes(factId)
                ? factId
                : visibleIds[visibleIndex++]
            );
        });
    };

    const orderedFunFacts = funFactsOrder
        .map(id => FUN_FACTS.find(fact => fact.id === id))
        .filter((fact): fact is typeof FUN_FACTS[number] => fact !== undefined);
    const visibleFunFacts = orderedFunFacts.filter(fact => !hiddenFunFacts.includes(fact.id));
    const hiddenFunFactItems = orderedFunFacts.filter(fact => hiddenFunFacts.includes(fact.id));

    const hideFunFactButton = (id: FunFactId, label: string, extraClassName = "") => (
        <button
            type="button"
            className={`btn btn-ghost btn-xs fun-fact-hide ${extraClassName}`.trim()}
            aria-label={`Hide ${label}`}
            title={`Hide ${label}`}
            onClick={() => hideFunFact(id)}
        >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="size-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.2A10.7 10.7 0 0112 5c5.2 0 9 4.5 10 7-.4 1.1-1.3 2.5-2.7 3.7M6.2 6.2C3.9 7.7 2.5 10 2 12c1 2.5 4.8 7 10 7 1.4 0 2.7-.3 3.8-.9" />
            </svg>
        </button>
    );

    return (
        <>
            <button
                className="btn btn-active btn-secondary btn-lg mt-4 w-full lg:w-64 text-nowrap overflow-x-hidden"
                onClick={
                    () => nav("/setup")
                }
            >
                Play Five Crowns
            </button>
            <div 
                className="divider divider-secondary text-xl p-5"
            >
                { 
                    statRangeLookback === "0d" 
                        ? "All Time Fun Facts" 
                        : `Fun Facts Last ${statRangeLookback}`
                }
            </div>
            <div className="fun-facts-content">
            <div
                id="general"
                style={{ order: funFactsOrder.indexOf("general") }}
                hidden={hiddenFunFacts.includes("general")}
                className="card fun-fact-card w-full bg-base-100 card-md shadow-lg mt-4 border-t-4 border-secondary"

            >
                <div
                    className="card-body p-0"
                >
                    <div className="flex items-center justify-between gap-2">
                        <h2
                            className="card-title ml-3 mt-3"
                        >
                            General
                        </h2>
                        {hideFunFactButton("general", 'General')}
                    </div>
                    <div
                        className="overflow-x-auto"
                    >
                        <table
                            className="table"
                        >
                            <tbody>
                                <tr>
                                    <td>
                                        Last Played
                                    </td>
                                    <th>
                                        {generalFacts.lastPlayed}
                                    </th>
                                </tr>
                                <tr>
                                    <td>
                                        Total Games
                                    </td>
                                    <th>
                                        {generalFacts.totalGames}
                                    </th>
                                </tr>
                                <tr>
                                    <td>
                                        Shortest Game
                                    </td>
                                    <th>
                                        {generalFacts.shortestGame}
                                    </th>
                                </tr>
                                <tr>
                                    <td>
                                        Longest Game
                                    </td>
                                    <th>
                                        {generalFacts.longestGame}
                                    </th>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
            <div
                id="games-played-trend"
                style={{ order: funFactsOrder.indexOf("games-played-trend") }}
                hidden={hiddenFunFacts.includes("games-played-trend")}
                className="card fun-fact-card w-full bg-base-100 card-md shadow-lg mt-4 border-t-4 border-secondary"

            >
                <div
                    className="card-body p-0"
                >
                    <div className="flex items-center justify-between gap-2">
                        <h2
                            className="card-title ml-3 mt-3"
                        >
                            Games Played Trend
                        </h2>
                        {hideFunFactButton("games-played-trend", 'Games Played Trend')}
                    </div>
                    <div
                        className="overflow-x-auto"
                    >
                        {
                            gamesPlayedTrendChartData.mainData && gamesPlayedTrendChartData.mainData.length > 0
                                ? (
                                    <div
                                        className="overflow-x-auto"
                                    >
                                        <div style={{ height: '300px' }}>
                                            <Line
                                                className="p-1"
                                                data={
                                                {
                                                    datasets: [
                                                        {
                                                            data: gamesPlayedTrendChartData.gapHighlight,
                                                            borderColor: "#505050",
                                                            backgroundColor: "transparent",
                                                            borderDash: [10, 5],
                                                            borderWidth: 10,
                                                            pointRadius: 0,
                                                            pointHitRadius: 20,
                                                            showLine: true,
                                                            order: 2,
                                                        },
                                                        {
                                                            // data: [
                                                            //     { x: "2025-05-04", y: 0 },
                                                            //     // { x: "2025-05-05", y: 1 },
                                                            //     { x: "2025-05-05", y: 2 },
                                                            //     { x: "2025-05-10", y: 3 },

                                                            //     { x: "2025-05-11", y: 4 },
                                                            //     { x: "2025-06-01", y: 5 },
                                                            //     { x: "2025-06-11", y: 5 },

                                                            //     // { x: "2027-05-10", y: 4 },
                                                            //     // { x: "2028-06-01", y: 5 },
                                                            //     // { x: "2028-06-02", y: 7 },

                                                            // ],
                                                            data: gamesPlayedTrendChartData.mainData,
                                                            borderColor: "#de2a8a",
                                                            backgroundColor: "#fff",
                                                            pointRadius: 6,
                                                            order: 1,
                                                        },
                                                    ],
                                                }
                                            }
                                            options={
                                                {
                                                    plugins: {
                                                        legend: {
                                                            display: false
                                                        },
                                                        tooltip: {
                                                            filter: (tooltipItem) => {
                                                                // Hide tooltip for gap highlight dataset (index 0)
                                                                return tooltipItem.datasetIndex !== 0;
                                                            },
                                                            callbacks: {
                                                                title: (tooltipItems) => {
                                                                    const item = tooltipItems[0];
                                                                    const date = new Date(item.parsed.x);
                                                                    return date.toLocaleDateString();
                                                                },
                                                                label: (tooltipItem) => {
                                                                    return `${tooltipItem.parsed.y} total games`;
                                                                }
                                                            },
                                                        displayColors: false, // This removes the colored box
                                                        },
                                                    },
                                                    responsive: true,
                                                    maintainAspectRatio: false,
                                                    scales: {
                                                        x: {
                                                            type: "time",
                                                            time: {
                                                                unit: "day", // Options: 'minute', 'hour', 'day', 'week', etc.
                                                                displayFormats: {
                                                                    month: "M/d/yy",
                                                                    week: "M/d/yy",
                                                                    day: " "
                                                                }
                                                            },
                                                            title: {
                                                                display: true,
                                                                text: "Tap Points for Details",
                                                            },
                                                            display: true,
                                                            grid: {
                                                                display: false
                                                            }
                                                        },
                                                        y: {
                                                            ticks: {
                                                                stepSize: 1,
                                                            },
                                                            min: 0,
                                                            // max: 10,
                                                            title: {
                                                                display: false,
                                                                text: "# Played"
                                                            },
                                                        },
                                                    },
                                                }
                                            }
                                        />
                                        </div>
                                        {gamesPlayedTrendChartData.gapDuration && (
                                            <div className="flex items-center justify-center mt-2 mb-3 text-sm">
                                                <svg width="40" height="10" className="mr-2">
                                                    <line x1="0" y1="5" x2="40" y2="5" stroke="#505050" strokeWidth="10" strokeDasharray="10,5" />
                                                </svg>
                                                <span className="text-sm font-semibold">Longest Gap {gamesPlayedTrendChartData.gapDuration}</span>
                                            </div>
                                        )}
                                    </div>
                                )
                                : (
                                    <p
                                        className="mx-3 mb-3 font-extralight"
                                    >
                                        N/A
                                    </p>
                                )
                        }
                    </div>
                </div>
            </div>
            <div
                id="wl-leaderboard"
                style={{ order: funFactsOrder.indexOf("wl-leaderboard") }}
                hidden={hiddenFunFacts.includes("wl-leaderboard")}
                className="card fun-fact-card w-full bg-base-100 card-md shadow-lg mt-4 border-t-4 border-secondary"

            >
                <div
                    className="card-body p-0"
                >
                    <div className="flex items-center justify-between gap-2">
                        <h2
                            className="card-title ml-3 mt-3"
                        >
                            W/L Leaderboard
                        </h2>
                        {hideFunFactButton("wl-leaderboard", 'W/L Leaderboard')}
                    </div>
                    {highlightChip()}
                    {
                        leaderboardData.length > 0
                            ? (
                                <div
                                    className="overflow-x-auto"
                                >
                                    <table
                                        className="table"
                                    >
                                        <thead>
                                            <tr>
                                                <th></th>
                                                <th>
                                                    W
                                                </th>
                                                <th>
                                                    L
                                                </th>
                                                <th>
                                                    AVG
                                                </th>
                                                <th>
                                                    PLAYER
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {
                                                leaderboardData.map(
                                                    x => (
                                                        <tr
                                                            key={x.player}
                                                            className="cursor-pointer"
                                                            style={highlightStyle(x.player)}
                                                            onClick={() => toggleHighlight(x.player)}
                                                        >
                                                            <td
                                                                className="text-xs font-bold"
                                                            >
                                                                {x.rank}
                                                            </td>
                                                            <td>
                                                                {x.wins}
                                                            </td>
                                                            <td>
                                                                {x.losses}
                                                            </td>
                                                            <td>
                                                                {x.average}
                                                            </td>
                                                            <td
                                                                className="cursor-pointer relative"
                                                                onClick={() => setClickedPlayer(clickedPlayer === x.player ? null : x.player)}
                                                            >
                                                                {x.player}
                                                                {clickedPlayer === x.player && (
                                                                    <div className="absolute z-10 bg-base-300 text-base-content px-2 py-1 rounded shadow-lg text-sm whitespace-nowrap right-full mr-2 top-0">
                                                                        {x.totalPlayerPoints}
                                                                    </div>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    )
                                                )
                                            }
                                        </tbody>
                                    </table>
                                </div>
                            )
                            : (
                                <p
                                    className="mx-3 mb-3 font-extralight"
                                >
                                    N/A
                                </p>
                            )
                    }
                </div>
            </div>
            <div
                id="win-streak-leaderboard"
                style={{ order: funFactsOrder.indexOf("win-streak-leaderboard") }}
                hidden={hiddenFunFacts.includes("win-streak-leaderboard")}
                className="card fun-fact-card w-full bg-base-100 card-md shadow-lg mt-4 border-t-4 border-secondary"
            >
                <div className="card-body p-0">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="card-title ml-3 mt-3">
                            Win Streak Leaderboard (All Time)
                        </h2>
                        {hideFunFactButton("win-streak-leaderboard", "Win Streak Leaderboard (All Time)")}
                    </div>
                    {highlightChip()}
                    {
                        winStreakLeaderboardData.length > 0
                            ? (
                                <>
                                    <p className="mx-3 text-sm font-light">
                                        Players with a longest streak of at least {MIN_WIN_STREAK_LENGTH} wins.
                                    </p>
                                    <div className="overflow-x-auto">
                                        <table className="table">
                                            <thead>
                                                <tr>
                                                    <th>PLAYER</th>
                                                    <th>LONGEST</th>
                                                    <th>CURRENT</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {winStreakLeaderboardData.map((entry) => (
                                                    <tr
                                                        key={entry.player}
                                                        className="cursor-pointer"
                                                        style={highlightStyle(entry.player)}
                                                        onClick={() => toggleHighlight(entry.player)}
                                                    >
                                                        <td>{entry.player}</td>
                                                        <td>
                                                            <div className="flex items-center gap-1">
                                                                <span>{entry.longest.length}</span>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-ghost btn-xs"
                                                                    aria-label={`Details for ${entry.player}'s longest winning streak`}
                                                                    onClick={(event) => {
                                                                        event.stopPropagation();
                                                                        showWinStreakDetails(entry, "longest");
                                                                    }}
                                                                >
                                                                    Details
                                                                </button>
                                                            </div>
                                                        </td>
                                                        <td>
                                                            <div className="flex items-center gap-1">
                                                                <span>{entry.current.length}</span>
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-ghost btn-xs"
                                                                    aria-label={`Details for ${entry.player}'s current winning streak`}
                                                                    onClick={(event) => {
                                                                        event.stopPropagation();
                                                                        showWinStreakDetails(entry, "current");
                                                                    }}
                                                                >
                                                                    Details
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </>
                            )
                            : (
                                <p className="mx-3 mb-3 font-extralight">
                                    No players have reached a {MIN_WIN_STREAK_LENGTH}-game winning streak yet.
                                </p>
                            )
                    }
                </div>
            </div>
            <div
                id="avg-score-leaderboard"
                style={{ order: funFactsOrder.indexOf("avg-score-leaderboard") }}
                hidden={hiddenFunFacts.includes("avg-score-leaderboard")}
                className="card fun-fact-card w-full bg-base-100 card-md shadow-lg mt-4 border-t-4 border-secondary"
            >
                <div
                    className="card-body p-0"
                >
                    <div className="flex items-center justify-between gap-2">
                        <h2
                            className="card-title ml-3 mt-3"
                        >
                            Avg Score Leaderboard
                        </h2>
                        {hideFunFactButton("avg-score-leaderboard", 'Avg Score Leaderboard')}
                    </div>
                    {highlightChip()}
                    {
                        avgScoreLeaderboardData.length > 0
                            ? (
                                <div
                                    className="overflow-x-auto"
                                >
                                    <table
                                        className="table"
                                    >
                                        <thead>
                                            <tr>
                                                <th></th>
                                                <th>
                                                    PLAYER
                                                </th>
                                                <th>
                                                    AVG SCORE / GAME
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {
                                                avgScoreLeaderboardData.map(
                                                    (x: any, i: number) => (
                                                        <tr
                                                            key={x.player}
                                                            className="cursor-pointer"
                                                            style={highlightStyle(x.player)}
                                                            onClick={() => toggleHighlight(x.player)}
                                                        >
                                                            <td
                                                                className="text-xs font-bold"
                                                            >
                                                                {i + 1}
                                                            </td>
                                                            <td>
                                                                {x.player}
                                                            </td>
                                                            <td>
                                                                {x.avg}
                                                                <span className="text-xs font-light ml-4 text-nowrap">
                                                                    {x.totalPoints} pts in {x.totalGames} {`game${x.totalGames === 1 ? "" : "s"}`}
                                                                </span>
                                                            </td>                                                            
                                                        </tr>
                                                    )
                                                )
                                            }
                                        </tbody>
                                    </table>
                                </div>
                            )
                            : (
                                <p
                                    className="mx-3 mb-3 font-extralight"
                                >
                                    N/A
                                </p>
                            )
                    }
                </div>
            </div>
            <div
                id="go-outs-leaderboard"
                style={{ order: funFactsOrder.indexOf("go-outs-leaderboard") }}
                hidden={hiddenFunFacts.includes("go-outs-leaderboard")}
                className="card fun-fact-card w-full bg-base-100 card-md shadow-lg mt-4 border-t-4 border-secondary"

            >
                <div
                    className="card-body p-0"
                >
                    <div className="flex items-center justify-between gap-2">
                        <h2
                            className="card-title ml-3 mt-3"
                        >
                            "Go Outs" Leaderboard
                        </h2>
                        {hideFunFactButton("go-outs-leaderboard", '"Go Outs" Leaderboard')}
                    </div>
                    {highlightChip()}
                    {
                        goOutsLeaderboardData.length > 0
                            ? (
                                <div
                                    className="overflow-x-auto"
                                >
                                    <table
                                        className="table"
                                    >
                                        <thead>
                                            <tr>
                                                <th></th>
                                                <th>
                                                    PLAYER
                                                </th>
                                                <th>
                                                    AVG 'GO OUTS' PER GAME
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {
                                                goOutsLeaderboardData.map(
                                                    x => (
                                                        <tr
                                                            key={x.player}
                                                            className="cursor-pointer"
                                                            style={highlightStyle(x.player)}
                                                            onClick={() => toggleHighlight(x.player)}
                                                        >
                                                            <td
                                                                className="text-xs font-bold"
                                                            >
                                                                {x.rank}
                                                            </td>
                                                            <td>
                                                                {x.player}
                                                            </td>
                                                            <td>
                                                                {x.goOutsPerGame}
                                                                <span className="text-xs font-light ml-4 text-nowrap">
                                                                    {x.totalGoOuts} in {x.gamesPlayed} {`game${x.gamesPlayed === 1 ? "" : "s"}`}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    )
                                                )
                                            }
                                        </tbody>
                                    </table>
                                </div>
                            )
                            : (
                                <p
                                    className="mx-3 mb-3 font-extralight"
                                >
                                    N/A
                                </p>
                            )
                    }
                </div>
            </div>
            <div
                id="game-durations"
                style={{ order: funFactsOrder.indexOf("game-durations") }}
                hidden={hiddenFunFacts.includes("game-durations")}
                className="card fun-fact-card w-full bg-base-100 card-md shadow-lg mt-4 border-t-4 border-secondary"

            >
                <div
                    className="card-body p-0"
                >
                    <div className="flex items-center justify-between gap-2">
                        <h2
                            className="card-title ml-3 mt-3"
                        >
                            Game Durations
                        </h2>
                        {hideFunFactButton("game-durations", 'Game Durations')}
                    </div>
                    {
                        gameDurationData.length > 0
                            ? (
                                <div
                                    className="overflow-x-auto"
                                >
                                    <table
                                        className="table"
                                    >
                                        <thead>
                                            <tr>
                                                <th>
                                                    PLAYERS
                                                </th>
                                                <th>
                                                    AVG DURATION
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {
                                                gameDurationData.map(
                                                    (x: any) => (
                                                        <tr
                                                            key={x.numberOfPlayers}
                                                        >
                                                            <td>
                                                                {x.numberOfPlayers}
                                                            </td>
                                                            <td>
                                                                {x.avgGameDuration}
                                                                <span className="text-xs font-light ml-4 text-nowrap">
                                                                    {x.gameCount} {`game${x.gameCount === 1 ? "" : "s"}`}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    )
                                                )
                                            }
                                        </tbody>
                                    </table>
                                </div>
                            )
                            : (
                                <p
                                    className="mx-3 mb-3 font-extralight"
                                >
                                    N/A
                                </p>
                            )
                    }
                </div>
            </div>
            <div
                id="worst-hands"
                style={{ order: funFactsOrder.indexOf("worst-hands") }}
                hidden={hiddenFunFacts.includes("worst-hands")}
                className="card fun-fact-card w-full bg-base-100 card-md shadow-lg mt-4 border-t-4 border-secondary"

            >
                <div
                    className="card-body p-0"
                >
                    <div className="flex items-center justify-between gap-2">
                        <h2
                            className="card-title ml-3 mt-3"
                        >
                            Worst Hands
                        </h2>
                        {hideFunFactButton("worst-hands", 'Worst Hands')}
                    </div>
                    {highlightChip()}
                    {
                        highestSingleHandScoreLeaderboardData.length > 0
                            ? (
                                <div
                                    className="overflow-x-auto"
                                >
                                    <table
                                        className="table"
                                    >
                                        <thead>
                                            <tr>
                                                <th></th>
                                                <th>
                                                    PLAYER
                                                </th>
                                                <th>
                                                    SCORE
                                                </th>
                                                <th>
                                                    WILD CARD(S)
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {
                                                highestSingleHandScoreLeaderboardData.map(
                                                    x => (
                                                        <tr
                                                            key={x.player}
                                                            className="cursor-pointer"
                                                            style={highlightStyle(x.player)}
                                                            onClick={() => toggleHighlight(x.player)}
                                                        >
                                                            <td
                                                                className="text-xs font-bold"
                                                            >
                                                                {x.rank}
                                                            </td>
                                                            <td>
                                                                {x.player}
                                                            </td>
                                                            <td>
                                                                {x.highestSingleHandScore}
                                                            </td>
                                                            <td>
                                                                {x.wildCards.join(", ")}
                                                            </td>
                                                        </tr>
                                                    )
                                                )
                                            }
                                        </tbody>
                                    </table>
                                </div>
                            )
                            : (
                                <p
                                    className="mx-3 mb-3 font-extralight"
                                >
                                    N/A
                                </p>
                            )
                    }
                </div>
            </div>
            <div
                id="lowest-score"
                style={{ order: funFactsOrder.indexOf("lowest-score") }}
                hidden={hiddenFunFacts.includes("lowest-score")}
                className="card fun-fact-card w-full bg-base-100 card-md shadow-lg mt-4 border-t-4 border-secondary"

            >
                <div
                    className="card-body p-0"
                >
                    <div className="flex items-center justify-between gap-2">
                        <h2
                            className="card-title ml-3 mt-3"
                        >
                            Lowest Score
                        </h2>
                        {hideFunFactButton("lowest-score", 'Lowest Score')}
                    </div>
                    {
                        lowestScoreAllTimeData.playersWithDates.length > 0
                            ? (
                                <div>
                                    <h3
                                        className="text-4xl ml-3 mb-3 font-bold"
                                    >
                                        {
                                            lowestScoreAllTimeData.score
                                        }
                                    </h3>
                                    <p
                                        className="text-lg ml-3 mb-3"
                                    >
                                        {
                                            lowestScoreAllTimeData.playersWithDates.join(', ')
                                        }
                                    </p>
                                </div>
                            )
                            : (
                                <p
                                    className="mx-3 mb-3 font-extralight"
                                >
                                    N/A
                                </p>
                            )
                    }
                </div>
            </div>
            <div
                id="score-distribution"
                style={{ order: funFactsOrder.indexOf("score-distribution") }}
                hidden={hiddenFunFacts.includes("score-distribution")}
                className="card fun-fact-card w-full bg-base-100 card-md shadow-lg mt-4 border-t-4 border-secondary"

            >
                <div
                    className="card-body p-0"
                >
                    <div className="flex items-center justify-between gap-2">
                        <h2
                            className="card-title ml-3 mt-3"
                        >
                            Score Distribution
                        </h2>
                        {hideFunFactButton("score-distribution", 'Score Distribution')}
                    </div>
                    <div
                        className="overflow-x-auto"
                    >
                        {
                            scoreDistributionData.length > 0
                                ? (
                                    <div
                                        className="overflow-x-auto"
                                    >
                                        <Bar
                                            className="p-1"
                                            data={
                                                {
                                                    datasets: [
                                                        {
                                                            data: scoreDistributionData,
                                                            backgroundColor: "#de2a8a",
                                                            borderColor: "#de2a8a",
                                                            borderWidth: 1,
                                                        },
                                                    ],
                                                }
                                            }
                                            options={
                                                {
                                                    plugins: {
                                                        legend: {
                                                            display: false
                                                        },
                                                        tooltip: {
                                                            callbacks: {
                                                                label: (tooltipItem) => {
                                                                    return `${tooltipItem.parsed.y} player${tooltipItem.parsed.y !== 1 ? 's' : ''}`;
                                                                }
                                                            },
                                                        displayColors: false, // This removes the colored box
                                                        },
                                                    },
                                                    responsive: true,
                                                    maintainAspectRatio: false,
                                                    scales: {
                                                        x: {
                                                            title: {
                                                                display: true,
                                                                text: "Score Ranges",
                                                            },
                                                            display: true,
                                                            grid: {
                                                                display: false
                                                            }
                                                        },
                                                        y: {
                                                            ticks: {
                                                                stepSize: 1,
                                                            },
                                                            min: 0,
                                                            title: {
                                                                display: false,
                                                                text: "Number of Games"
                                                            },
                                                        },
                                                    },
                                                }
                                            }
                                        />
                                    </div>
                                )
                                : (
                                    <p
                                        className="mx-3 mb-3 font-extralight"
                                    >
                                        N/A
                                    </p>
                                )
                        }
                    </div>
                </div>
            </div>
            {/* <div
                id="games-by-month"
                style={{ order: funFactsOrder.indexOf("games-by-month") }}
                hidden={hiddenFunFacts.includes("games-by-month")}
                className="card fun-fact-card w-full bg-base-100 card-md shadow-lg mt-4 border-t-4 border-secondary"

            >
                <div
                    className="card-body p-0"
                >
                    <div className="flex items-center justify-between gap-2">
                        <h2
                            className="card-title ml-3 mt-3"
                        >
                            Games by Month
                        </h2>
                        {hideFunFactButton("games-by-month", 'Games by Month')}
                    </div>
                    {
                        leaderboardData.length > 0 
                            ? (
                                <div 
                                    className="overflow-x-auto"
                                >
                                    <table 
                                        className="table"
                                    >
                                        <thead>
                                            <tr>
                                                <th>
                                                    MONTH
                                                </th>
                                                <th>
                                                    # OF GAMES
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {
                                                gamesByMonthData.map(
                                                    x => (
                                                        <tr
                                                            key={x[0]}
                                                        >
                                                            <td>
                                                                {x[0]}
                                                            </td>
                                                            <td>
                                                                {x[1]}
                                                            </td>
                                                        </tr>
                                                    )
                                                )
                                            }
                                        </tbody>
                                    </table>
                                </div>
                            )
                            : (
                                <p
                                    className="mx-3 mb-3 font-extralight"
                                >
                                    N/A
                                </p>
                            )
                    }
                </div>
            </div> */}
            <div
                id="all-games"
                style={{ order: funFactsOrder.indexOf("all-games") }}
                hidden={hiddenFunFacts.includes("all-games")}
                className="card fun-fact-card w-full bg-base-100 card-md shadow-lg mt-4 border-t-4 border-secondary"

            >
                <div
                    className="card-body p-0"
                >
                    <div className="flex items-center">
                        <h2
                            className="card-title ml-3 mt-3"
                            onDoubleClick={
                                () => setShowCopyPasteButtons(
                                    !showCopyPasteButtons
                                )
                            }
                        >
                            Game History
                        </h2>
                        {
                            showCopyPasteButtons && (
                                <svg
                                    onClick={
                                        () => pasteModalRef.current?.showModal()
                                    }
                                    xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2.5" stroke="currentColor" className="size-3 inline ml-auto mr-3">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.666 3.888A2.25 2.25 0 0 0 13.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 0 1-.75.75H9a.75.75 0 0 1-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 0 1-2.25 2.25H6.75A2.25 2.25 0 0 1 4.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 0 1 1.927-.184" />
                                </svg>
                            )
                        }
                        {hideFunFactButton("all-games", "Game History", "ml-auto")}
                    </div>
                    {
                        allGames.length > 0
                            ? (
                                <div
                                    className="overflow-x-auto"
                                >
                                    <table
                                        className="table"
                                    >
                                        <thead>
                                            <tr>
                                                <th>
                                                    DATE
                                                </th>
                                                <th>
                                                    PLAYERS
                                                    <span
                                                        className="text-xs font-light ml-4"
                                                    >
                                                        1<sup>st</sup> - N<sup>th</sup>
                                                    </span>
                                                </th>
                                                <th></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {
                                                allGames.map(
                                                    x => (
                                                        <tr
                                                            key={x.date}
                                                        >
                                                            <td>
                                                                {x.date}
                                                            </td>
                                                            <td>
                                                                <div
                                                                    className="inline"
                                                                >
                                                                    {
                                                                        x.players.split(', ').map(
                                                                            (entry, i) => (
                                                                                <span key={entry}>
                                                                                    {i > 0 && ', '}
                                                                                    {
                                                                                        highlightedPlayer !== null && entry.startsWith(`${highlightedPlayer} (`)
                                                                                            ? (
                                                                                                <span
                                                                                                    className="rounded px-1 font-semibold"
                                                                                                    style={highlightStyle(highlightedPlayer)}
                                                                                                >
                                                                                                    {entry}
                                                                                                </span>
                                                                                            )
                                                                                            : entry
                                                                                    }
                                                                                </span>
                                                                            )
                                                                        )
                                                                    }
                                                                    {
                                                                        showCopyPasteButtons && (
                                                                            <svg
                                                                                xmlns="http://www.w3.org/2000/svg"
                                                                                fill="none"
                                                                                viewBox="0 0 24 24"
                                                                                strokeWidth="2.5"
                                                                                stroke="currentColor"
                                                                                className="size-3 inline ml-1 mb-1"
                                                                                onClick={
                                                                                    () => {
                                                                                        copyTextToClipboard(
                                                                                            JSON.stringify(x.result)
                                                                                        );

                                                                                        copiedModalRef.current?.showModal();
                                                                                    }
                                                                                }
                                                                            >
                                                                                <path strokeLinecap="round" strokeLinejoin="round" d="M15.666 3.888A2.25 2.25 0 0 0 13.5 2.25h-3c-1.03 0-1.9.693-2.166 1.638m7.332 0c.055.194.084.4.084.612v0a.75.75 0 0 1-.75.75H9a.75.75 0 0 1-.75-.75v0c0-.212.03-.418.084-.612m7.332 0c.646.049 1.288.11 1.927.184 1.1.128 1.907 1.077 1.907 2.185V19.5a2.25 2.25 0 0 1-2.25 2.25H6.75A2.25 2.25 0 0 1 4.5 19.5V6.257c0-1.108.806-2.057 1.907-2.185a48.208 48.208 0 0 1 1.927-.184" />
                                                                            </svg>
                                                                        )
                                                                    }
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    )
                                                )
                                            }
                                        </tbody>
                                    </table>
                                </div>
                            )
                            : (
                                <p
                                    className="mx-3 mb-3 font-extralight"
                                >
                                    N/A
                                </p>
                            )
                    }
                </div>
            </div>
            </div>
            <dialog
                ref={winStreakModalRef}
                className="modal modal-bottom sm:modal-middle"
            >
                <div className="modal-backdrop bg-base-300"></div>
                <div className="modal-box">
                    <form method="dialog">
                        <button
                            className="btn btn-lg btn-circle btn-ghost absolute right-2 top-2"
                            aria-label="Close win streak details"
                        >
                            ✕
                        </button>
                    </form>
                    <h3 className="font-bold text-lg">
                        {selectedWinStreak?.player}&apos;s {selectedWinStreak?.type} winning streak
                    </h3>
                    {
                        selectedWinStreak && selectedWinStreak.games.length > 0
                            ? (
                                <div className="overflow-x-auto mt-3">
                                    <table className="table table-sm">
                                        <thead>
                                            <tr>
                                                <th>DATE</th>
                                                <th>PLAYERS</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {selectedWinStreak.games.map((game, index) => (
                                                <tr key={`${game.end}-${index}`}>
                                                    <td>{new Date(game.end).toLocaleDateString()}</td>
                                                    <td>{getGameHistoryData([game])[0].players}</td>
                                                </tr>
                                            ))}
                                            {selectedWinStreak.endedBy && (
                                                <tr className="bg-warning/25 font-semibold">
                                                    <td>{new Date(selectedWinStreak.endedBy.end).toLocaleDateString()}</td>
                                                    <td>
                                                        Streak ended by:{" "}
                                                        {getGameHistoryData([selectedWinStreak.endedBy])[0].players}
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            )
                            : (
                                <p className="py-4">
                                    No active winning streak.
                                </p>
                            )
                    }
                </div>
            </dialog>
            <dialog
                ref={copiedModalRef}
                className="modal modal-bottom sm:modal-middle"
            >
                <div className="modal-backdrop bg-base-300"></div>
                <div
                    className="modal-box"
                >
                    <form
                        method="dialog"
                    >
                        <button
                            className="btn btn-lg btn-circle btn-ghost absolute right-2 top-2">
                            ✕
                        </button>
                    </form>
                    <h3
                        className="font-bold text-lg"
                    >
                        Copied Game...
                    </h3>
                    <p
                        className="py-4"
                    >
                        Now paste it in a text message, email, or someplace to share...
                    </p>
                </div>
            </dialog>
            <dialog
                ref={pasteModalRef}
                className="modal modal-bottom sm:modal-middle"
            >
                <div className="modal-backdrop bg-base-300"></div>
                <div
                    className="modal-box"
                >
                    <form
                        method="dialog"
                    >
                        <button
                            className="btn btn-lg btn-circle btn-ghost absolute right-2 top-2">
                            ✕
                        </button>
                    </form>
                    <h3
                        className="font-bold text-lg"
                    >
                        Paste Game...
                    </h3>
                    <p
                        className="py-4"
                    >
                        Make sure a valid game is on your clipboard, then press Paste Game to add to your games...
                    </p>
                    <div
                        className="modal-action"
                    >
                        <form
                            method="dialog"
                        >
                            {/* if there is a button in form, it will close the modal */}
                            <button
                                className="btn"
                                onClick={
                                    async () => {
                                        const clip = await navigator.clipboard.readText();
                                        const validateResult = await validateGameResult(clip);

                                        if (validateResult.success) {

                                            const duplicateGame = allGames
                                                .map(
                                                    x => x.result
                                                )
                                                .some(
                                                    x => (
                                                        x.start === validateResult.data.start
                                                        && x.end === validateResult.data.end
                                                    )
                                                )
                                                ;

                                            if (!duplicateGame) {
                                                // console.log("addNewGameResult");
                                                addNewGameResult(
                                                    validateResult.data
                                                    , emailForSaving
                                                );
                                            }
                                        }

                                        // console.log(
                                        //     "paste"
                                        //     , clip
                                        //     , validateGameResult(
                                        //         clip
                                        //     )
                                        // );
                                    }
                                }
                            >
                                Paste Game
                            </button>
                        </form>
                    </div>
                </div>
            </dialog>

            <nav
                className="fun-facts-nav"
                aria-label="Fun facts navigation"
                onKeyDown={event => {
                    if (event.key === "Escape") {
                        setFunFactsNavOpen(false);
                    }
                }}
            >
                <div
                    id="fun-facts-nav-menu"
                    className="fun-facts-nav-menu"
                    hidden={!funFactsNavOpen}
                >
                    <div className="fun-facts-nav-heading">Fun facts</div>
                    {visibleFunFacts.map((fact, index) => (
                        <div key={fact.id} className="fun-facts-nav-row">
                            <button
                                type="button"
                                className="btn btn-sm fun-facts-nav-item"
                                onClick={() => scrollToFunFactsSection(fact.id)}
                            >
                                <span className="badge badge-sm fun-facts-nav-number">{index + 1}</span>
                                {fact.label}
                            </button>
                            <div className="fun-facts-nav-reorder">
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-xs"
                                    aria-label={`Move ${fact.label} up`}
                                    title="Move up"
                                    disabled={index === 0}
                                    onClick={() => moveFunFact(fact.id, -1)}
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="size-4">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="m5 15 7-7 7 7" />
                                    </svg>
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-xs"
                                    aria-label={`Move ${fact.label} down`}
                                    title="Move down"
                                    disabled={index === visibleFunFacts.length - 1}
                                    onClick={() => moveFunFact(fact.id, 1)}
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="size-4">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="m19 9-7 7-7-7" />
                                    </svg>
                                </button>
                            </div>
                        </div>
                    ))}
                    {hiddenFunFactItems.length > 0 && (
                        <>
                            <div className="fun-facts-nav-heading fun-facts-hidden-heading">Hidden · tap eye to show</div>
                            {hiddenFunFactItems.map(fact => (
                                <button
                                    key={fact.id}
                                    type="button"
                                    className="btn btn-sm fun-facts-nav-item fun-facts-hidden-item"
                                    aria-label={`Show ${fact.label}`}
                                    title={`Show ${fact.label}`}
                                    onClick={() => showFunFact(fact.id)}
                                >
                                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" className="size-5">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12s3.4-7 9.5-7 9.5 7 9.5 7-3.4 7-9.5 7-9.5-7-9.5-7Z" />
                                        <circle cx="12" cy="12" r="2.5" />
                                    </svg>
                                    {fact.label}
                                </button>
                            ))}
                        </>
                    )}
                </div>
                <button
                    type="button"
                    className="btn btn-secondary btn-circle shadow-lg"
                    aria-label={funFactsNavOpen ? "Close fun facts navigation" : "Open fun facts navigation"}
                    aria-expanded={funFactsNavOpen}
                    aria-controls="fun-facts-nav-menu"
                    title="Fun facts navigation"
                    onClick={() => setFunFactsNavOpen(open => !open)}
                >
                    {funFactsNavOpen ? (
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" className="size-6">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                        </svg>
                    ) : (
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="size-6">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 5.25h16.5m-16.5 6h16.5m-16.5 6h16.5" />
                        </svg>
                    )}
                </button>
            </nav>
        </>
    );
};