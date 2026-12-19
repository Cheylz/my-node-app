const state = { queries: 0, totalMs: 0, errors: 0 };

const round = (x) => Math.round(x * 100) / 100;

module.exports = {
    recordQuery(ms) {
        state.queries++;
        state.totalMs += ms;
    },

    recordError() {
        state.errors++;
    },

    snapshot(cacheStats) {
        return {
            queries: state.queries,
            avgTime: state.queries === 0 ? 0 : round(state.totalMs / state.queries),
            errors: state.errors,
            cacheHitRate: cacheStats.hitRate,
        };
    },
};
