import 'package:flutter/material.dart';
import '../models/business_models.dart';
import '../services/analysis_service.dart';
import '../services/database_service.dart';
import '../services/unit_service.dart';
import 'app_shell.dart';

/// Inventory Log: the user types ONLY the product name, opening stock and closing stock.
/// What was sold and its value are worked out automatically and shown on each card.
class InventoryView extends StatelessWidget {
  final List<Inventory> items;
  final List<Sale> sales;
  final VoidCallback onChanged;
  const InventoryView({super.key, required this.items, required this.sales, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final lines = StockCalc.lines(sales, items).where((l) => l.hasInventory).toList();
    return Scaffold(
      appBar: AppBar(
        title: const Text('Inventory Log'),
        actions: [
          IconButton(
            icon: const Icon(Icons.delete_sweep_outlined),
            tooltip: 'Futa Zote',
            onPressed: items.isEmpty ? null : () => _clearAll(context),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(12, 12, 12, 90),
        children: [
          if (lines.isEmpty)
            const Padding(padding: EdgeInsets.symmetric(vertical: 40), child: Center(child: Text('Hakuna taarifa bado. Bonyeza + kuongeza.'))),
          ...lines.map((l) => _card(context, l)),
        ],
      ),
      floatingActionButton: FloatingActionButton(onPressed: () => _editor(context), child: const Icon(Icons.add)),
    );
  }

  Widget _card(BuildContext context, ProductLine l) {
    final u = l.unitLabel;
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: l.stock == null ? null : () => _editor(context, existing: l.stock),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(l.name, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            Row(children: [
              _cell('Opening', '${StockCalc.qty(l.opening)} $u'),
              _cell('Closing', '${StockCalc.qty(l.closing)} $u'),
              _cell('Zimeuzwa', '${StockCalc.qty(l.sold)} $u', bold: true),
            ]),
            if (l.soldNormalized.isNotEmpty)
              Padding(padding: const EdgeInsets.only(top: 4), child: Text('Zimeuzwa kwa kipimo cha kawaida: ${l.soldNormalized}', style: const TextStyle(fontSize: 12, color: Colors.black54))),
            const SizedBox(height: 8),
            if (l.unitMismatch)
              Text('Stock inahesabiwa kwa $u (${l.unitMeasure.familyName}) lakini bei za bidhaa hii ziko kwa kipimo kingine. Badilisha kipimo cha stock ili kiendane na bei.', style: const TextStyle(color: Color(0xFFB0453B), fontSize: 12))
            else if (l.closingAboveOpening)
              const Text('Closing ni kubwa kuliko Opening, kwa hiyo hakuna mauzo yaliyohesabiwa. Kagua namba.', style: TextStyle(color: Color(0xFFB0453B), fontSize: 12))
            else if (!l.hasPrice)
              const Text('Weka bei ya bidhaa hii kwenye Sales Log ili thamani ya mauzo ionekane.', style: TextStyle(color: Color(0xFFB07A00), fontSize: 12))
            else
              Text('Thamani ya mauzo: ${money(l.revenue)}  (${StockCalc.qty(l.sold)} $u × ${money(l.price)})', style: const TextStyle(color: Color(0xFF174A7E), fontWeight: FontWeight.w600)),
          ]),
        ),
      ),
    );
  }

  Widget _cell(String label, String value, {bool bold = false}) => Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: const TextStyle(fontSize: 11, color: Colors.black54)),
          Text(value, style: TextStyle(fontSize: 16, fontWeight: bold ? FontWeight.bold : FontWeight.w500)),
        ]),
      );

  Future<void> _clearAll(BuildContext context) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Futa Inventory Log Zote?'),
        content: const Text('Taarifa zote za sasa zitahifadhiwa kwanza kwenye "Rekodi za Hesabu" (menu ya juu), kisha zitafutwa kwenye log hii. Endelea?'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('GHAIRI')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('FUTA')),
        ],
      ),
    );
    if (ok == true) {
      final title = 'Inventory Log - ${DateTime.now().toIso8601String().substring(0, 16).replaceFirst('T', ' ')}';
      await DatabaseService.instance.archiveCurrentState(title);
      await DatabaseService.instance.clearInventory();
      onChanged();
    }
  }

  /// Units that match the price list of [name] (e.g. prices in ml -> suggest ml / l / 250ml).
  String _hint(String name) {
    final k = StockCalc.key(name);
    if (k.isEmpty) return '';
    final fams = sales.where((s) => StockCalc.key(s.item) == k).map((s) => s.measure.family).toSet();
    if (fams.isEmpty) return '';
    final sizes = sales.where((s) => StockCalc.key(s.item) == k).map((s) => s.measure.label).toSet().join(', ');
    final f = fams.first;
    final use = f == UnitFamily.volume ? 'ml au l (au chupa kama 250ml)' : f == UnitFamily.mass ? 'g au kg (au pack kama 500g)' : 'pcs au pack';
    return 'Bei za bidhaa hii ziko kwa: $sizes. Hesabu stock kwa $use.';
  }

  Future<void> _editor(BuildContext context, {Inventory? existing}) async {
    final p = TextEditingController(text: existing?.product ?? '');
    final o = TextEditingController(text: existing != null ? StockCalc.qty(existing.openingQty) : '');
    final cl = TextEditingController(text: existing != null ? StockCalc.qty(existing.closingQty) : '');
    final unit = TextEditingController(text: existing?.stockUnit ?? 'kg');
    final action = await showDialog<String>(
      context: context,
      builder: (_) => StatefulBuilder(
        builder: (ctx, setLocal) {
          final m = UnitService.parse(unit.text);
          final u = m == null ? '' : m.countLabel;
          final hint = _hint(p.text);
          return AlertDialog(
            title: Text(existing == null ? 'Inventory Log - Ongeza' : 'Inventory Log - Hariri'),
            content: SizedBox(
              width: 420,
              child: SingleChildScrollView(
                child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                  TextField(controller: p, onChanged: (_) => setLocal(() {}), textCapitalization: TextCapitalization.sentences, decoration: InputDecoration(labelText: 'Jina la Bidhaa', helperText: hint.isEmpty ? null : hint, helperMaxLines: 3)),
                  const SizedBox(height: 12),
                  const Text('Stock inahesabiwa kwa kipimo gani?', style: TextStyle(fontSize: 12, color: Colors.black54)),
                  const SizedBox(height: 6),
                  Wrap(spacing: 8, runSpacing: 4, children: [
                    for (final c in const ['kg', 'g', 'l', 'ml', 'pcs', 'pack'])
                      ChoiceChip(label: Text(c), selected: m != null && m.amount == 1 && m.unit == c, onSelected: (_) => setLocal(() => unit.text = c)),
                  ]),
                  TextField(
                    controller: unit,
                    onChanged: (_) => setLocal(() {}),
                    decoration: InputDecoration(
                      labelText: 'Kipimo (mf. kg, ml, au 250ml kama unahesabu chupa za 250ml)',
                      helperText: m == null
                          ? 'Sijaelewa kipimo hiki. Tumia: ml, l, g, kg, pcs, pack'
                          : m.amount == 1
                              ? 'Idadi zote zitahesabiwa kwa ${m.unit} (${m.familyName}).'
                              : 'Kila kipande kinachohesabiwa ni pack ya ${m.label} (jumla ${UnitService.pretty(m.base, m.family)} kila kimoja).',
                      helperMaxLines: 3,
                      helperStyle: TextStyle(color: m == null ? const Color(0xFFB0453B) : const Color(0xFF2E7D32)),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(controller: o, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: 'Opening Stock (idadi ya mwanzo${u.isEmpty ? '' : ', $u'})')),
                  const SizedBox(height: 12),
                  TextField(controller: cl, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: 'Closing Stock (idadi iliyobaki${u.isEmpty ? '' : ', $u'})', helperText: 'Acha wazi kama bado hujahesabu: hakuna mauzo yatakayohesabiwa.', helperMaxLines: 2)),
                ]),
              ),
            ),
            actions: [
              if (existing != null)
                TextButton(onPressed: () => Navigator.pop(ctx, 'delete'), style: TextButton.styleFrom(foregroundColor: Colors.red), child: const Text('FUTA')),
              TextButton(onPressed: () => Navigator.pop(ctx, null), child: const Text('GHAIRI')),
              FilledButton(onPressed: () => Navigator.pop(ctx, 'save'), child: const Text('HIFADHI')),
            ],
          );
        },
      ),
    );
    if (!context.mounted) return;
    if (action == 'save') {
      final name = p.text.trim();
      if (name.isEmpty) {
        _say(context, 'Andika jina la bidhaa.');
        return;
      }
      final measure = UnitService.parse(unit.text);
      if (measure == null) {
        _say(context, 'Chagua kipimo cha stock: kg, g, l, ml, pcs, pack (au 250ml).');
        return;
      }
      final opening = double.tryParse(o.text.trim().replaceAll(',', '.')) ?? 0;
      // Empty closing = nothing counted yet = nothing sold (never "everything sold").
      final closing = cl.text.trim().isEmpty ? opening : (double.tryParse(cl.text.trim().replaceAll(',', '.')) ?? opening);
      if (opening < 0 || closing < 0) {
        _say(context, 'Idadi haiwezi kuwa hasi.');
        return;
      }
      final clash = items.any((x) => x.id != existing?.id && StockCalc.key(x.product) == StockCalc.key(name));
      if (clash) {
        _say(context, '"$name" tayari ipo kwenye Inventory Log. Ihariri badala ya kuiongeza tena.');
        return;
      }
      final inv = Inventory(id: existing?.id, product: name, openingQty: opening, closingQty: closing, stockUnit: measure.amount == 1 ? measure.unit : measure.label);
      if (existing == null) {
        await DatabaseService.instance.addInventory(inv);
      } else {
        await DatabaseService.instance.updateInventory(inv);
      }
      onChanged();
    } else if (action == 'delete' && existing?.id != null) {
      await DatabaseService.instance.deleteInventory(existing!.id!);
      onChanged();
    }
  }

  void _say(BuildContext context, String msg) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
}
