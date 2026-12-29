//! Shared structured error wire types emitted across the Rust and WASM engine boundary.

use serde::Serialize;
use tsify::Tsify;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EditError {
    DeleteNotGap,
    MutateNotIupac,
    MoveNoGapTarget,
    MoveNotIupac,
}

impl EditError {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::DeleteNotGap => "DeleteNotGap",
            Self::MutateNotIupac => "MutateNotIupac",
            Self::MoveNoGapTarget => "MoveNoGapTarget",
            Self::MoveNotIupac => "MoveNotIupac",
        }
    }
}

impl std::fmt::Display for EditError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(self.as_str())
    }
}

impl std::error::Error for EditError {}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Tsify)]
pub struct InvalidCharacterContext {
    #[serde(rename = "sequenceId")]
    pub sequence_id: String,
    pub position: usize,
    pub line: usize,
    #[serde(rename = "invalidChar")]
    pub invalid_char: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub byte: Option<u8>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Tsify)]
pub struct ErrorContext {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub row: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub col: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub base: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub frame: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mode: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub direction: Option<String>,
    #[serde(rename = "sequenceId", skip_serializing_if = "Option::is_none")]
    pub sequence_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub position: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<usize>,
    #[serde(rename = "invalidChar", skip_serializing_if = "Option::is_none")]
    pub invalid_char: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub byte: Option<u8>,
    #[serde(rename = "invalidCharacters", skip_serializing_if = "Option::is_none")]
    pub invalid_characters: Option<Vec<InvalidCharacterContext>>,
}

/// Error thrown across the WASM boundary. Converted to a plain JS object via
/// `From<StructuredEngineError> for JsValue`; `Tsify` only emits its TS declaration.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Tsify)]
pub struct StructuredEngineError {
    pub code: String,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context: Option<Box<ErrorContext>>,
}

impl std::fmt::Display for StructuredEngineError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}: {}", self.code, self.message)
    }
}

impl std::error::Error for StructuredEngineError {}

impl From<StructuredEngineError> for JsValue {
    fn from(error: StructuredEngineError) -> Self {
        serde_wasm_bindgen::to_value(&error)
            .unwrap_or_else(|_| JsValue::from_str(&error.to_string()))
    }
}

impl StructuredEngineError {
    pub(crate) fn new(
        code: EditError,
        message: String,
        context: Option<Box<ErrorContext>>,
    ) -> Self {
        Self::with_code(code.as_str(), message, context)
    }

    pub(crate) fn with_code(
        code: impl Into<String>,
        message: String,
        context: Option<Box<ErrorContext>>,
    ) -> Self {
        Self {
            code: code.into(),
            message,
            context,
        }
    }
}
