from app.settings import configured_value


def test_example_placeholders_are_not_treated_as_credentials(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "replace_with_your_anthropic_api_key")
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "your_firebase_project_id")
    assert configured_value("ANTHROPIC_API_KEY") is None
    assert configured_value("FIREBASE_PROJECT_ID") is None


def test_real_configuration_values_are_preserved(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-example-test-value")
    assert configured_value("ANTHROPIC_API_KEY") == "sk-ant-example-test-value"
