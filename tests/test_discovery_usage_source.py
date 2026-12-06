import unittest

from research.shared.discovery_usage_source import usage_bucket


class DiscoveryUsageCutoff(unittest.TestCase):
    def test_one_percent_boundary(self):
        self.assertEqual(usage_bucket(0.99, 1), 'low')
        self.assertEqual(usage_bucket(1.0, 1), 'active')
        self.assertEqual(usage_bucket(1.01, 1), 'active')
