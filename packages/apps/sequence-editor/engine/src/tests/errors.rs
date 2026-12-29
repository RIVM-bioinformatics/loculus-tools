//! Unit tests for shared structured engine error wire serialization.

use crate::errors::{EditError, ErrorContext, StructuredEngineError};

#[test]
fn structured_error_serializes_code_message_and_optional_context() {
    let error = StructuredEngineError::new(
        EditError::DeleteNotGap,
        "Cannot delete non-gap character 'G' at row 2, column 4. Mutate it to '-' first.".into(),
        Some(Box::new(ErrorContext {
            row: Some(2),
            col: Some(4),
            base: Some("G".into()),
            ..ErrorContext::default()
        })),
    );
    assert_eq!(
        serde_json::to_value(&error).unwrap(),
        serde_json::json!({
            "code": "DeleteNotGap",
            "message": "Cannot delete non-gap character 'G' at row 2, column 4. Mutate it to '-' first.",
            "context": { "row": 2, "col": 4, "base": "G" },
        })
    );

    let without_context = StructuredEngineError {
        code: "UnexpectedRuntimeError".into(),
        message: "Failed".into(),
        context: None,
    };
    assert_eq!(
        serde_json::to_value(&without_context).unwrap(),
        serde_json::json!({ "code": "UnexpectedRuntimeError", "message": "Failed" })
    );
}
