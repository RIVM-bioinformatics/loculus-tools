//! Test-only benchmarks and alternatives for matrix substring search.

use super::*;
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

// Shared benchmark configuration and algorithm dispatch.
type SearchFn = fn(&[Vec<u8>], &str, MatrixType) -> SearchResult;

const SIX_MER_LEN: usize = 6;
const BIG_FASTA_PATH: &str = "PATH_TO_BIG_FASTA";
const WARMUP_RUNS: usize = 2;
const SAMPLES: usize = 11;
const RUNS_PER_SAMPLE: usize = 5;

#[global_allocator]
static DHAT_ALLOC: dhat::Alloc = dhat::Alloc;

#[derive(Clone, Copy)]
enum SearchAlgorithm<'a> {
    Direct {
        name: &'static str,
        search: SearchFn,
    },
    SixMerIndex {
        index: &'a SixMerIndex,
        build_time: Duration,
        size_bytes: usize,
    },
}

impl SearchAlgorithm<'_> {
    /// Returns the label used for this algorithm in the benchmark report.
    fn name(&self) -> &'static str {
        match self {
            Self::Direct { name, .. } => name,
            Self::SixMerIndex { .. } => "sixmer_index",
        }
    }

    /// Returns index setup time in milliseconds and retained index size in KiB.
    fn index_metrics(&self) -> (f64, f64) {
        match self {
            Self::Direct { .. } => (0.0, 0.0),
            Self::SixMerIndex {
                build_time,
                size_bytes,
                ..
            } => (
                build_time.as_secs_f64() * 1000.0,
                *size_bytes as f64 / 1024.0,
            ),
        }
    }

    /// Runs this algorithm against a matrix and query.
    fn search(&self, matrix: &[Vec<u8>], query: &str, matrix_type: MatrixType) -> SearchResult {
        match self {
            Self::Direct { search, .. } => search(matrix, query, matrix_type),
            Self::SixMerIndex { index, .. } => index.search(matrix, query, matrix_type),
        }
    }
}

// Search implementations used only by the benchmark.
struct SixMerIndex {
    positions_by_mer: HashMap<[u8; SIX_MER_LEN], Vec<u32>>,
    row_offsets: Vec<usize>,
}

impl SixMerIndex {
    /// Builds a six-mer position index for the matrix.
    ///
    /// Matrix edits make the index stale, so the benchmark builds it once and
    /// reports its setup cost separately from query timings.
    ///
    /// # Panics
    /// Panics if the matrix exceeds the index's 4 GiB position limit.
    fn build(matrix: &[Vec<u8>]) -> Self {
        let total_bases: usize = matrix.iter().map(Vec::len).sum();
        u32::try_from(total_bases).expect("Six-mer benchmark index supports up to 4 GiB");

        let mut positions_by_mer = HashMap::new();
        let mut row_offsets = Vec::with_capacity(matrix.len());
        let mut offset = 0;

        for sequence in matrix {
            row_offsets.push(offset);
            for (column, mer) in sequence.windows(SIX_MER_LEN).enumerate() {
                let key = std::array::from_fn(|i| mer[i].to_ascii_uppercase());
                positions_by_mer
                    .entry(key)
                    .or_insert_with(Vec::new)
                    .push((offset + column) as u32);
            }
            offset += sequence.len();
        }

        Self {
            positions_by_mer,
            row_offsets,
        }
    }

    /// Searches six-mer candidates, falling back to sliding windows for short queries.
    fn search(&self, matrix: &[Vec<u8>], query: &str, matrix_type: MatrixType) -> SearchResult {
        let query_bytes = query.as_bytes();
        if query_bytes.is_empty() {
            return SearchResult::empty(query);
        }
        if query_bytes.len() < SIX_MER_LEN {
            return sliding_window_search(matrix, query, matrix_type);
        }

        let key = std::array::from_fn(|i| query_bytes[i].to_ascii_uppercase());
        let Some(candidates) = self.positions_by_mer.get(&key) else {
            return SearchResult::empty(query);
        };

        let mut positions = Vec::new();
        let mut truncated = false;
        for &candidate in candidates {
            let absolute_position = candidate as usize;
            let row = self
                .row_offsets
                .partition_point(|&row_offset| row_offset <= absolute_position)
                .saturating_sub(1);
            let column = absolute_position - self.row_offsets[row];
            let sequence = &matrix[row];
            if query_bytes.len() > sequence.len().saturating_sub(column)
                || !sequence[column..column + query_bytes.len()].eq_ignore_ascii_case(query_bytes)
            {
                continue;
            }

            if positions.len() >= MAX_SEARCH_RESULTS {
                truncated = true;
                break;
            }
            positions.push(Match {
                row,
                col: column,
                matrix_type,
            });
        }

        SearchResult {
            query: query.to_string(),
            num_matches: positions.len(),
            truncated,
            positions,
        }
    }
}

/// Searches rows with Boyer–Moore–Horspool skips while preserving overlapping hits.
fn boyer_moore_horspool_search(
    matrix: &[Vec<u8>],
    query: &str,
    matrix_type: MatrixType,
) -> SearchResult {
    let query_bytes = query.as_bytes();
    if query_bytes.is_empty() {
        return SearchResult::empty(query);
    }

    let query_len = query_bytes.len();
    let mut skip = [query_len; 256];
    for (index, byte) in query_bytes.iter().take(query_len - 1).enumerate() {
        skip[byte.to_ascii_uppercase() as usize] = query_len - index - 1;
    }

    let mut positions = Vec::new();
    let mut truncated = false;

    'rows: for (row, sequence) in matrix.iter().enumerate() {
        if sequence.len() < query_len {
            continue;
        }

        let last_start = sequence.len() - query_len;
        let mut start = 0;
        while start <= last_start {
            let matches = (0..query_len)
                .rev()
                .all(|offset| sequence[start + offset].eq_ignore_ascii_case(&query_bytes[offset]));

            if matches {
                if positions.len() >= MAX_SEARCH_RESULTS {
                    truncated = true;
                    break 'rows;
                }
                positions.push(Match {
                    row,
                    col: start,
                    matrix_type,
                });
                // Advance one position so overlapping matches are retained.
                start += 1;
            } else {
                let last_byte = sequence[start + query_len - 1].to_ascii_uppercase();
                start += skip[last_byte as usize];
            }
        }
    }

    SearchResult {
        query: query.to_string(),
        num_matches: positions.len(),
        truncated,
        positions,
    }
}

// Fixture helpers create representative hit and no-hit query inputs.
/// Generates a deterministic DNA query that does not occur in the matrix.
///
/// # Panics
/// Panics if none of the 128 generated candidates is absent.
fn find_absent_query(matrix: &[Vec<u8>], length: usize) -> String {
    for seed in 1_u32..=128 {
        let mut state = seed;
        let query = (0..length)
            .map(|_| {
                state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                b"ACGT"[(state >> 24) as usize % 4] as char
            })
            .collect::<String>();

        if sliding_window_search(matrix, &query, MatrixType::Nucleotide)
            .positions
            .is_empty()
        {
            return query;
        }
    }
    panic!("Could not find an absent query of length {}", length);
}

// Contract tests ensure the alternatives return the same ordered results as the baseline.
/// Covers case-insensitive, overlapping, empty, missing, and capped matches.
#[test]
fn boyer_moore_horspool_matches_sliding_window_contract() {
    let matrix = vec![b"aAaAa".to_vec(), b"TTTT".to_vec()];

    for query in ["", "AaA", "tt", "missing"] {
        assert_eq!(
            boyer_moore_horspool_search(&matrix, query, MatrixType::Nucleotide),
            sliding_window_search(&matrix, query, MatrixType::Nucleotide),
            "Mismatch for query {query:?}"
        );
    }

    let repetitive_matrix = vec![vec![b'A'; MAX_SEARCH_RESULTS + 1]];
    assert_eq!(
        boyer_moore_horspool_search(&repetitive_matrix, "A", MatrixType::Nucleotide),
        sliding_window_search(&repetitive_matrix, "A", MatrixType::Nucleotide)
    );
}

/// Covers indexed lookup, short-query fallback, overlapping hits, and truncation.
#[test]
fn six_mer_index_matches_sliding_window_contract() {
    let matrix = vec![b"aAaAaAaAa".to_vec(), b"TTTTTT".to_vec()];
    let index = SixMerIndex::build(&matrix);

    for query in ["", "AaAaAa", "tttttt", "A", "CCCCCC"] {
        assert_eq!(
            index.search(&matrix, query, MatrixType::Nucleotide),
            sliding_window_search(&matrix, query, MatrixType::Nucleotide),
            "Mismatch for query {query:?}"
        );
    }

    let repetitive_matrix = vec![vec![b'A'; MAX_SEARCH_RESULTS + SIX_MER_LEN]];
    let repetitive_index = SixMerIndex::build(&repetitive_matrix);
    assert_eq!(
        repetitive_index.search(&repetitive_matrix, "AAAAAA", MatrixType::Nucleotide),
        sliding_window_search(&repetitive_matrix, "AAAAAA", MatrixType::Nucleotide)
    );
}

// The ignored manual benchmark loads the large local FASTA and prints the comparison.
/// Compares search latency and memory across the configured algorithms.
#[test]
#[ignore = "manual benchmark, requires large input data"]
fn benchmark_search() {
    let fasta = std::fs::read_to_string(BIG_FASTA_PATH).expect("Failed to read FASTA file");
    let mut engine = MsaEngine::new();
    engine.load_fasta(&fasta).expect("Fasta should load");
    let matrix = &engine.nucleotide_sequences;

    let total_bases: usize = matrix.iter().map(Vec::len).sum();
    println!(
        "Input: {} record, {} total bases, {:.1} MiB fasta",
        matrix.len(),
        total_bases,
        fasta.len() as f64 / (1024.0 * 1024.0)
    );

    let source = matrix
        .iter()
        .find(|sequence| sequence.len() >= 45)
        .expect("Need at least one sequence of 45 bases or more");
    let short_start = source.len() / 2;
    let long_start = source.len() / 3;
    let short_query =
        String::from_utf8(source[short_start..short_start + 8].to_vec()).expect("ASCII sequence");
    let long_query =
        String::from_utf8(source[long_start..long_start + 30].to_vec()).expect("ASCII sequence");
    let absent_query = find_absent_query(matrix, 30);

    let queries = [
        ("single_base", "A".to_string()),
        ("short_query", short_query),
        ("long_query", long_query),
        ("absent_query", absent_query),
    ];

    let (six_mer_index, index_build_time, index_size_bytes) = profile_six_mer_index(matrix);

    let algorithms = [
        SearchAlgorithm::Direct {
            name: "sliding_window",
            search: sliding_window_search,
        },
        SearchAlgorithm::Direct {
            name: "BMH",
            search: boyer_moore_horspool_search,
        },
        SearchAlgorithm::SixMerIndex {
            index: &six_mer_index,
            build_time: index_build_time,
            size_bytes: index_size_bytes,
        },
    ];

    let selected_algorithm = std::env::var("SEARCH_BENCH_ALGO").ok();
    if let Some(selected) = selected_algorithm.as_deref() {
        assert!(
            algorithms
                .iter()
                .any(|algorithm| algorithm.name() == selected),
            "Unknown algorithm selected: {selected}"
        );
    }

    print_table_border();
    println!(
        "| {:<14} | {:<16} | {:>3} | {:>6} | {:>9} | {:>11} | {:>11} | {:>12} | {:>13} | {:>14} |",
        "Algorithm",
        "Query",
        "Len",
        "Hits",
        "Truncated",
        "Median ms",
        "Indexing ms",
        "Index KiB",
        "Allocated KiB",
        "Peak extra KiB"
    );
    print_table_border();

    for algorithm in algorithms {
        let algorithm_name = algorithm.name();
        if selected_algorithm
            .as_deref()
            .is_some_and(|selected| selected != algorithm_name)
        {
            continue;
        }

        for (query_name, query) in &queries {
            let expected = sliding_window_search(matrix, query, MatrixType::Nucleotide);
            let result = algorithm.search(matrix, query, MatrixType::Nucleotide);

            assert_eq!(
                result, expected,
                "{algorithm_name} disagrees for query {query_name}"
            );

            for _ in 0..WARMUP_RUNS {
                std::hint::black_box(algorithm.search(matrix, query, MatrixType::Nucleotide));
            }

            let mut sample_us = Vec::with_capacity(SAMPLES);
            let (allocated_bytes, peak_extra_bytes, profiled_result) =
                profile_one_search(algorithm, matrix, query);

            assert_eq!(
                profiled_result, expected,
                "{algorithm_name} disagrees for query {query_name}"
            );
            drop(profiled_result);
            for _ in 0..SAMPLES {
                let start = Instant::now();
                for _ in 0..RUNS_PER_SAMPLE {
                    std::hint::black_box(algorithm.search(matrix, query, MatrixType::Nucleotide));
                }

                let elapsed_us = start.elapsed().as_secs_f64() * 1_000_000.0;
                sample_us.push(elapsed_us / RUNS_PER_SAMPLE as f64);
            }

            sample_us.sort_by(f64::total_cmp);
            let median_us = sample_us[SAMPLES / 2];
            let median_ms = median_us / 1000.0;
            let (indexing_ms, index_kib) = algorithm.index_metrics();
            let allocated_kib = allocated_bytes as f64 / 1024.0;
            let peak_extra_kib = peak_extra_bytes as f64 / 1024.0;

            println!(
                "| {:<14} | {:<16} | {:>3} | {:>6} | {:>9} | {:>11.2} | {:>11.2} | {:>12.1} | {:>13.1} | {:>14.1} |",
                algorithm_name,
                query_name,
                query.len(),
                result.num_matches,
                result.truncated,
                median_ms,
                indexing_ms,
                index_kib,
                allocated_kib,
                peak_extra_kib,
            );
        }
    }
    print_table_border();
}

// ASCII table formatting keeps the benchmark output compact and aligned.
/// Prints a separator matching the benchmark table's column widths.
fn print_table_border() {
    println!(
        "+{:-<16}+{:-<18}+{:-<5}+{:-<8}+{:-<11}+{:-<13}+{:-<13}+{:-<14}+{:-<15}+{:-<16}+",
        "", "", "", "", "", "", "", "", "", ""
    );
}

// DHAT profiles one search or one-time index construction independently.
/// Measures allocations and peak additional heap for one query.
fn profile_one_search(
    algorithm: SearchAlgorithm<'_>,
    matrix: &[Vec<u8>],
    query: &str,
) -> (u64, usize, SearchResult) {
    let _profiler = dhat::Profiler::builder().testing().build();

    let before = dhat::HeapStats::get();
    let result = std::hint::black_box(algorithm.search(matrix, query, MatrixType::Nucleotide));
    let after = dhat::HeapStats::get();

    let allocated_bytes = after.total_bytes.saturating_sub(before.total_bytes);
    let peak_extra_bytes = after.max_bytes.saturating_sub(before.curr_bytes);

    (allocated_bytes, peak_extra_bytes, result)
}

/// Builds the six-mer index and measures its time and retained heap size.
fn profile_six_mer_index(matrix: &[Vec<u8>]) -> (SixMerIndex, Duration, usize) {
    let _profiler = dhat::Profiler::builder().testing().build();

    let before = dhat::HeapStats::get();
    let start = Instant::now();
    let index = SixMerIndex::build(matrix);
    let build_time = start.elapsed();
    let after = dhat::HeapStats::get();

    let retained_bytes = after.curr_bytes.saturating_sub(before.curr_bytes);

    (index, build_time, retained_bytes)
}
